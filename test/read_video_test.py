"""取视频脚本（`scripts/read_video.py`）里会**静默退化**的那几条规则。

这条路真正难的部分（`packed_info_data` 里的 md5、从消息定位到月份目录下的 mp4）
全在**错误的静默**上：这个脚本最可能的失败方式是"返回一个说得通的 reason，
但其实本该取到"。这个文件盯的就是那些。

盯的四条：

1. **md5 从 `packed_info_data` 里取，且优先取 32 位的那一段**——blob 里混着别的
   十六进制碎片（长度、类型标记），取错一段就定位不到文件，而失败长得和
   "微信清理掉了"一模一样；
2. **同一个 local_id 在不同分片里会重复**（`local_id` 只在单个分片内唯一），
   要取 create_time 最大的那条——否则取到的是几年前的旧视频；
3. **按目录扫而不是只读 hardlink 表**——本机实测 `msg/video/` 有 5568 个 mp4，
   而 `video_hardlink_info_v4` 只有 486 行，只用表会把 93% 的视频说成"取不到"；
4. **三种结果要分开**：拿到文件 / 取不到但说清原因 / 配置层的错。

不接数据库：`fetch_video_rows` 与整条媒体链都打桩。CI 的 python job 里没有
sqlcipher3，所以按仓库里既有的做法把它换成 stdlib sqlite3（这些用例不碰真实加密库）。
"""
import contextlib
import importlib.util
import io
import json
import os
import sqlite3
import sys
import tempfile
import types
import unittest
from pathlib import Path
from unittest.mock import patch

SCRIPTS = Path(__file__).resolve().parents[1] / 'scripts'
sys.path.insert(0, str(SCRIPTS))

spec = importlib.util.spec_from_file_location('read_video', SCRIPTS / 'read_video.py')
rv = importlib.util.module_from_spec(spec)
with patch.dict(sys.modules, {'sqlcipher3': types.SimpleNamespace(dbapi2=sqlite3)}):
    spec.loader.exec_module(rv)

TALKER = 'wxid_example'

#: `(local_id, create_time, packed_info_data)`
#:
#: **头部字节不是十六进制字符**——这是实测出来的：`packed_info_data` 的头 8 字节是
#: `08 32 10 0b 22 22 42 20`，其中 08/10/0b/22/22/20 都不是 hex 字符，所以它们
#: 天然把 md5 与前后的碎片隔开。若把整段 hex **字符串**再 hex 编码一遍（那是错的），
#: 头部就变成连续的 hex 字符，会与 md5 粘成一段 40 字符的长串。
VIDEO_ROW = (2159, 1796087080, bytes([0x08, 0x32, 0x10, 0x0b, 0x22, 0x22, 0x42, 0x20])
              + b'9e00657c151cebbef2fc57b0d67726a4' + b'X')
TEXT_ROW = (1, 1796087080, b'')


def make_packed(md5_hex):
    """造一个与真实结构一致的 packed_info_data：头（**非 hex 字节**）+ 32 位 md5 + 尾。"""
    return (bytes([0x08, 0x32, 0x10, 0x0b, 0x22, 0x22, 0x42, 0x20])
            + md5_hex.encode() + b'X')


def run_main(argv, *, rows=(VIDEO_ROW,), files=None, root=None):
    """跑一次 main()，返回 (退出码, 解析后的 JSON, 调用记录)。"""
    calls = {'order': []}

    def fake_fetch(db_path, key_hex, salt, talker, passphrase=''):
        calls['order'].append('fetch_video_rows')
        calls['talker'] = talker
        return list(rows)

    tmp_root = root or tempfile.mkdtemp()
    video_dir = Path(tmp_root) / 'msg' / 'video' / '2026-12'
    video_dir.mkdir(parents=True, exist_ok=True)
    for name, content in (files or {}).items():
        (video_dir / name).write_bytes(content)

    cfg = {'ntDbPath': os.path.join(tmp_root, 'db_storage', 'message', 'message_0.db'),
           'ntKey': '', 'ntSalt': '', 'wxid': 'wxid_example_4c8e'}
    # main() 只检查 ntDbPath 存在（真读库的是 fetch_video_rows，那儿打了桩）
    os.makedirs(os.path.dirname(cfg['ntDbPath']), exist_ok=True)
    with open(cfg['ntDbPath'], 'w', encoding='utf-8') as fh:
        fh.write('x')

    out = io.StringIO()
    with patch.object(rv, '_utils') as fake_utils, \
         patch.object(rv, 'E') as fake_e, \
         patch.object(rv, 'fetch_video_rows', side_effect=fake_fetch), \
         patch.object(rv, 'probe_seconds', return_value=12), \
         patch.object(sys, 'argv', ['read_video.py'] + argv), \
         contextlib.redirect_stdout(out):
        fake_utils.load_config.return_value = cfg
        fake_utils.decrypt_lock.side_effect = lambda v: v
        code = rv.main()

    lines = [l for l in out.getvalue().splitlines() if l.strip().startswith('{')]
    parsed = json.loads(lines[-1]) if lines else None
    return code, parsed, calls


class Md5FromPackedTests(unittest.TestCase):
    """从 `packed_info_data` 里取 md5 —— 这一步错了，后面全错。"""

    def test_picks_the_32_hex_digit_run(self):
        packed = make_packed('9e00657c151cebbef2fc57b0d67726a4')
        self.assertEqual(rv.md5_from_packed(packed), '9e00657c151cebbef2fc57b0d67726a4')

    def test_prefers_the_32_digit_run_over_shorter_fragments(self):
        """blob 里混着别的十六进制碎片（长度、类型标记）。

        取错那一个 → 定位不到文件 → 失败长得和"微信清理掉了"一样，用户白等。
        碎片与 md5 之间要有**非 hex 字节**隔开——否则它们会粘成一段更长的串。
        """
        packed = b'\xff' + b'ab' + b'\xff' + b'9e00657c151cebbef2fc57b0d67726a4' + b'X'
        self.assertEqual(rv.md5_from_packed(packed), '9e00657c151cebbef2fc57b0d67726a4')

    def test_returns_empty_for_a_non_buffer(self):
        self.assertEqual(rv.md5_from_packed(None), '')
        self.assertEqual(rv.md5_from_packed('not bytes'), '')

    def test_returns_empty_when_there_is_no_hex_run(self):
        self.assertEqual(rv.md5_from_packed(b'\x00\x01\x02\x03'), '')

    def test_a_16_digit_fallback_is_used_when_no_32_digit_run_exists(self):
        # 没有 32 位时退回最长的 16–64 位片段，而不是空手而归
        packed = b'\xff' + b'abcdef0123456789' + b'\xff'
        self.assertEqual(rv.md5_from_packed(packed), 'abcdef0123456789')


class FindVideoFileTests(unittest.TestCase):
    """定位文件 —— 必须**扫目录**，不能只信 hardlink 表。"""

    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.video = self.root / 'msg' / 'video'

    def test_finds_the_file_in_a_month_directory(self):
        (self.video / '2026-12').mkdir(parents=True)
        target = self.video / '2026-12' / 'abc123.mp4'
        target.write_bytes(b'\x00\x00\x00\x18ftypmp42')
        found = rv.find_video_file(str(self.video), 'abc123')
        self.assertEqual(found, str(target))

    def test_picks_the_newest_copy_when_several_exist(self):
        """同一个 md5 可能在几个月目录里各存一份——新的那份才是微信在用的。"""
        for month in ('2026-11', '2026-12'):
            (self.video / month).mkdir(parents=True)
        old = self.video / '2026-11' / 'dup.mp4'
        new = self.video / '2026-12' / 'dup.mp4'
        old.write_bytes(b'old')
        new.write_bytes(b'new')
        os.utime(old, (1000, 1000))
        os.utime(new, (2000, 2000))
        self.assertEqual(rv.find_video_file(str(self.video), 'dup'), str(new))

    def test_returns_empty_when_the_file_is_gone(self):
        """微信清理掉了老视频 —— 这是**取不到**，不是错误。"""
        (self.video / '2026-12').mkdir(parents=True)
        self.assertEqual(rv.find_video_file(str(self.video), 'gone'), '')

    def test_returns_empty_when_the_root_does_not_exist(self):
        self.assertEqual(rv.find_video_file(str(self.root / 'nope'), 'abc'), '')

    def test_returns_empty_for_an_empty_md5(self):
        self.assertEqual(rv.find_video_file(str(self.video), ''), '')


class ReadVideoTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def test_reports_the_path_and_metadata(self):
        code, data, _ = run_main(
            ['--talker', TALKER, '--local-id', '2159'],
            files={'9e00657c151cebbef2fc57b0d67726a4.mp4': b'\x00\x00\x00\x18ftypmp42' * 100},
            root=self.tmp)
        self.assertEqual(code, 0)
        self.assertTrue(data['success'])
        self.assertTrue(data['path'].endswith('9e00657c151cebbef2fc57b0d67726a4.mp4'))
        self.assertEqual(data['md5'], '9e00657c151cebbef2fc57b0d67726a4')
        self.assertGreater(data['bytes'], 0)
        self.assertEqual(data['seconds'], 12)

    def test_a_missing_file_is_a_reason_not_an_error(self):
        code, data, _ = run_main(['--talker', TALKER, '--local-id', '2159'],
                                 files={}, root=self.tmp)
        self.assertEqual(code, 0, '取不到不是错误，是"取不到"')
        self.assertTrue(data['success'])
        self.assertIn('本机没有这段视频', data['reason'])
        # 要说清是"微信清理了"，不是"本机缺东西"
        self.assertIn('微信', data['hint'])

    def test_an_unknown_id_says_the_message_is_not_there(self):
        """会话里有视频，但没有这个编号——两件事要分开说。

        说成"没有视频消息"会让助手对用户说"这段聊天里没有视频"，
        而用户眼前明明就有一条视频（只是编号过期了）。
        """
        code, data, calls = run_main(['--talker', TALKER, '--local-id', '9999'],
                                      rows=(VIDEO_ROW,), root=self.tmp)
        self.assertEqual(code, 0)
        self.assertIn('没有编号 #9999', data['reason'])
        self.assertIn('有', data['hint'])

    def test_a_session_with_no_video_at_all_says_so(self):
        code, data, _ = run_main(['--talker', TALKER, '--local-id', '9999'],
                                 rows=(), root=self.tmp)
        self.assertEqual(code, 0)
        self.assertIn('没有找到视频消息', data['reason'])

    def test_the_same_local_id_in_two_shards_picks_the_newest(self):
        """**同一个 local_id 在不同分片里会重复**——`local_id` 只在单个分片内唯一。

        取**首个**命中会拿到旧分片那条，于是助手递来一段视频，这里却给出
        几年前的另一段——而且失败得很像样（它确实是视频）。

        正确行为：取 create_time 最大的那条。
        """
        old = (2159, 1733471662, make_packed('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'))
        new = (2159, 1796087080, make_packed('9e00657c151cebbef2fc57b0d67726a4'))
        _, data, _ = run_main(
            ['--talker', TALKER, '--local-id', '2159'],
            rows=(old, new),
            files={'9e00657c151cebbef2fc57b0d67726a4.mp4': b'\x00\x00\x00\x18ftypmp42'},
            root=self.tmp)
        self.assertEqual(data.get('md5'), '9e00657c151cebbef2fc57b0d67726a4',
                         '应取最新那条的 md5')

    def test_a_bad_config_is_an_error_not_a_reason(self):
        out = io.StringIO()
        with patch.object(rv, '_utils') as fake_utils, \
             patch.object(sys, 'argv', ['read_video.py', '--talker', TALKER, '--local-id', '1']), \
             contextlib.redirect_stdout(out):
            fake_utils.load_config.return_value = {}
            fake_utils.decrypt_lock.side_effect = lambda v: v
            code = rv.main()
        data = json.loads(out.getvalue().strip().splitlines()[-1])
        self.assertEqual(code, 1)
        self.assertFalse(data['success'])
        self.assertIn('ntDbPath', data['error'])

    def test_the_talker_is_passed_through(self):
        _, _, calls = run_main(['--talker', TALKER, '--local-id', '2159'], root=self.tmp)
        self.assertEqual(calls['talker'], TALKER)


if __name__ == '__main__':
    unittest.main()
