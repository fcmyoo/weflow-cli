#!/usr/bin/env python3
"""取一段微信视频：本机定位文件、给出路径与元信息（给助手的 `look_at_video` 用）。

用法: read_video.py --talker <username> --local-id <id> [--json]

输出（JSON 在最后一行）:
  {"success": true, "path": "D:/.../xxx.mp4", "bytes": 2652378, "md5": "...", "seconds": 12}
  {"success": true, "reason": "...", "hint": "..."}      # 取不到，且说清是哪一种取不到
  {"success": false, "error": "..."}                     # 配置/解密层面的错

**为什么视频要单独一个脚本，而不能照抄图片那条路**：

图片的 md5 在消息的 `message_content` 里（`<img md5="...">`），导出侧已经解析好了。
视频的 md5 **不在** `message_content` 里——那一列是压缩过的二进制，XML 藏在
`compress_content` 里且需要解压。真正的视频标识在**另一个列** `packed_info_data`：
它是一小段定长 blob，里面直接就是 32 位十六进制 md5（实测 40–42 字节，形如
`0832100b2222422032707fea538f9ff7049a31c2821ed7e79X`）。这列**不在**导出侧的列清单里，
所以走 `fetch_messages_from_shards` 拿不到它——只能自己查一次。

**这个 md5 对应的是本地文件名，不是 hardlink 表里的 md5 列**（实测：`video_hardlink_info_v4`
的 md5 列与 `file_name` 常常不同，md5 列更像原始片段的哈希）。按文件名去找才对。

**为什么按目录扫而不是只读 hardlink 表**：本机实测 `msg/video/` 下有 5568 个 mp4，
而 `video_hardlink_info_v4` 只有 486 行——**hardlink 表不是完整索引**（它只记微信
「自己认得」的那部分）。只用表会把 93% 的视频说成"取不到"。目录扫描一次约 0.15 秒。

**取不到的三种原因要分开说**：
1. 消息不是视频（类型 43）→ 说清类型；
2. 消息是视频但文件已被微信清理 → 这是最常见的一种（实测 43487 条视频消息里，
   本机还剩文件的只有 3444 条，**微信会定期清理老视频**，不是本机的问题）；
3. 配置/解密层面的错 → 那是错误，不是"取不到"。
"""
import argparse
import json
import os
import sys

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, SCRIPT_DIR)

import _utils                      # noqa: E402
import export_chat_html as E       # noqa: E402

#: 消息类型 43 = 视频（与 `export_chat_html.MSG_TYPES` 一致）
VIDEO_LOCAL_TYPE = 43

#: `packed_info_data` 里的 md5 定长 32 位十六进制。实测 blob 是 40–42 字节，
#: 前后夹着几字节的长度/类型标记，所以**按"连续十六进制串"切**而不是按固定偏移。
_MD5_HEX = '0123456789abcdefABCDEF'


def _ok(payload):
    print(json.dumps(dict(success=True, **payload), ensure_ascii=False))
    return 0


def _fail(message):
    print(json.dumps({'success': False, 'error': message}, ensure_ascii=False))
    return 1


def md5_from_packed(packed):
    """从 `packed_info_data` 里取出视频 md5。

    **优先取 32 位的那一段**：blob 里常有别的十六进制碎片（长度、类型标记），
    只有正好 32 位的那个才是 md5。找不到 32 位的就退回最长的 16–64 位片段。
    """
    if not isinstance(packed, (bytes, bytearray)):
        return ''
    candidates = []
    current = ''
    for byte in packed:
        char = chr(byte)
        if char in _MD5_HEX:
            current += char
            continue
        if len(current) >= 16:
            candidates.append(current)
        current = ''
    if len(current) >= 16:
        candidates.append(current)
    if not candidates:
        return ''
    exact = [c for c in candidates if len(c) == 32]
    if exact:
        return exact[0].lower()
    fallback = [c for c in candidates if 16 <= len(c) <= 64]
    return fallback[0].lower() if fallback else ''


def video_root(config):
    """`msg/video/` 的绝对路径。从 `ntDbPath` 反推（与 `media_index.account_root` 同一口径）。"""
    db_path = config.get('ntDbPath') or ''
    if not db_path:
        return ''
    # ntDbPath = <账号目录>/db_storage/message/message_0.db → 上三层是账号目录
    account_dir = os.path.dirname(os.path.dirname(os.path.dirname(db_path)))
    return os.path.join(account_dir, 'msg', 'video')


def find_video_file(root, md5):
    """在 `msg/video/<月份>/` 下按 md5 找 mp4。**先快后慢**：glob 命中即返回。

    命中多条时取**最新修改**的那个：同一个 md5 可能有多个副本（不同月份目录里
    各存一份），新的那份才是微信当前在用的。
    """
    if not root or not md5:
        return ''
    if not os.path.isdir(root):
        return ''
    direct = os.path.join(root, md5 + '.mp4')
    hits = []
    try:
        for dirpath, _dirnames, filenames in os.walk(root):
            for name in filenames:
                if name.lower() == md5 + '.mp4':
                    hits.append(os.path.join(dirpath, name))
    except OSError:
        return ''
    if not hits:
        return ''
    try:
        hits.sort(key=lambda p: os.path.getmtime(p), reverse=True)
    except OSError:
        pass
    return hits[0]


def probe_seconds(path):
    """视频时长（秒）。取不到就是 0——**附带信息，不是这条路的成败条件**。"""
    try:
        import subprocess
        out = subprocess.run(
            ['ffprobe', '-v', 'error', '-show_entries', 'format=duration',
             '-of', 'default=noprint_wrappers=1:nokey=1', path],
            capture_output=True, text=True, timeout=20,
        )
        if out.returncode != 0:
            return 0
        return int(float((out.stdout or '0').strip() or 0))
    except Exception:
        return 0


def fetch_video_rows(db_path, key_hex, salt, talker, passphrase=''):
    """读这个会话里所有视频消息：(local_id, create_time, packed_info_data)。

    **不走 `fetch_messages_from_shards`**：那一列不在导出侧的列清单里，取不到。
    自己按 `Msg_<md5(talker)>` 表查，好处是只取需要的列，不必解压正文。
    """
    from nt_common import derive_database_key, discover_message_shards, table_columns

    rows = []
    for shard in discover_message_shards(db_path):
        conn = None
        try:
            shard_key, shard_salt = derive_database_key(shard, key_hex, salt, passphrase)
            conn, _ = E.connect(shard, shard_key, shard_salt)
            cur = conn.cursor()
            table = 'Msg_' + __import__('hashlib').md5(talker.encode()).hexdigest()
            cur.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (table,))
            if not cur.fetchone():
                continue
            available = table_columns(cur, table)
            if 'local_type' not in available:
                continue
            has_packed = 'packed_info_data' in available
            packed_expr = '"packed_info_data"' if has_packed else 'NULL'
            cur.execute(
                'SELECT "local_id", "create_time", %s FROM "%s" WHERE "local_type" = ?'
                % (packed_expr, table), (VIDEO_LOCAL_TYPE,))
            for row in cur.fetchall():
                rows.append((row[0], row[1], row[2]))
        except Exception:
            continue          # 少读一个分片 = 少一段视频，不是致命错误
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass
    return rows


def _passphrase(config):
    for name in ('favPassphrase', 'decryptKey'):
        value = config.get(name) or ''
        if not value:
            continue
        try:
            value = _utils.decrypt_lock(value)
        except Exception:
            continue
        if value:
            return value
    return ''


def main():
    parser = argparse.ArgumentParser(description='取一段微信视频')
    parser.add_argument('--talker', required=True, help='会话的 username（不是显示名）')
    parser.add_argument('--local-id', required=True, type=int, help='消息的 local_id')
    parser.add_argument('--json', action='store_true', help='输出 JSON（本脚本只输出 JSON）')
    args = parser.parse_args()

    config = _utils.load_config()
    db_path = config.get('ntDbPath') or ''
    if not db_path or not os.path.exists(db_path):
        return _fail('配置里没有可用的 ntDbPath')
    try:
        key_hex = _utils.decrypt_lock(config.get('ntKey', ''))
    except Exception as exc:
        return _fail('解不出数据库密钥: %s' % exc)
    salt = config.get('ntSalt', '')
    passphrase = _passphrase(config)

    rows = fetch_video_rows(db_path, key_hex, salt, args.talker, passphrase)
    if not rows:
        return _ok({'reason': '这个会话里没有找到视频消息'})

    # **同一个 local_id 在不同分片里会重复**（`local_id` 只在单个分片内唯一）。
    # 取 **create_time 最大**的那条：助手侧展示消息也是按时间排的，
    # 它递来的编号指的是用户眼前那条最新的。
    same_id = [r for r in rows if int(r[0] or 0) == args.local_id]
    if not same_id:
        # 这个会话有视频，但**没有这个编号**——两件事要说开，
        # 否则助手会说"没有视频"，而用户眼前明明有一条。
        return _ok({
            'reason': '这个会话里没有编号 #%d 的视频消息' % args.local_id,
            'hint': '这个会话有 %d 条视频消息，但没有这个编号——编号可能过期了' % len(rows),
        })
    row = max(same_id, key=lambda r: int(r[1] or 0))

    md5 = md5_from_packed(row[2])
    if not md5:
        return _ok({
            'reason': '编号 #%d 的视频消息里没有可用的文件标识' % args.local_id,
            'hint': '这条消息可能只有缩略图，没有可下载的视频文件',
        })

    root = video_root(config)
    path = find_video_file(root, md5)
    if not path:
        return _ok({
            'reason': '本机没有这段视频的文件',
            'hint': ('微信会定期清理旧视频（只留最近的）。'
                     '这不是本机缺东西——是微信把老的视频删了。'),
            'md5': md5,
        })

    size = os.path.getsize(path)
    payload = {
        'path': path,
        'bytes': size,
        'md5': md5,
        'seconds': probe_seconds(path),
        'create_time': int(row[1] or 0),
    }
    print(json.dumps(dict(success=True, **payload), ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
    sys.exit(main())
