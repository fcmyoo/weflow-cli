"""免费档 embedding 的三道护栏：token 估算、按 token 分批、单条 8K 裁剪，外加滑动窗口限速。

为什么有这三条（2026-11-18 实测）：
· 硅基流动 bge-m3 免费档的官方限流是 **RPM 2,000 / TPM 500,000 / 上下文 8K**
  （api-docs.siliconflow.cn 的 Rate limits 页与该模型页）。官方对 embedding 类给的是
  **区间**，而免费模型的固定值要登录 Models 页才看得到——所以代码里取实测到的下限值。
· **8K 是单条上限，不是整批上限**（实测：单条 8095 token 能过、~7500 失败；同批总 token
  到 111,072 还能过）。而请求失败是**整批**失败——一条超长文本会让同批 31 条无辜陪葬。
  bge-m3 又**不接受 `truncate` 参数**（实测带 truncate 一样 400），所以只能客户端裁。
· token 估算必须**保守高估**。实测（42 条真实语料逐条打 API 标定）：朴素的 `len(text)`
  在长文本上低估约 30%，而长文恰恰是最容易撞 8K 的那一档——**低估三成的护栏等于没有护栏**。
  现用公式在 40 条真实混合语料上最小估算/真实比值 1.05，**无一条低估**。

夹具全是假的：不联网、不打真实 API、不碰真索引。
"""

import importlib.util
import sys
import time
import unittest
from pathlib import Path

SCRIPTS = Path(__file__).resolve().parents[1] / 'scripts'
sys.path.insert(0, str(SCRIPTS))

spec = importlib.util.spec_from_file_location('semantic_search', SCRIPTS / 'semantic_search.py')
ss = importlib.util.module_from_spec(spec)
spec.loader.exec_module(ss)


class EstimateTokensTest(unittest.TestCase):
    def test_empty_is_zero(self):
        self.assertEqual(ss.estimate_tokens(''), 0)

    def test_never_under_counts_known_samples(self):
        """真实打 API 标定出来的样本：估算必须 >= 真实值。

        这些 (文本, 真实 token) 对是 2026-11-18 **逐条发真实 API**、读
        `usage.prompt_tokens` 记下来的（不是估的、不是编的）。**任何一条低估都是回归**
        ——护栏一旦低估就会放行超限请求。

        ⚠️ 这里曾写过一版**编造的**基准（把 `'短消息'` 的真实值写成 22，实际是 5），
        测试立刻报红。教训：**基准值必须真的打一次 API 取**——凭印象填的数字会让
        "护栏有效"这个断言变成自证。
        """
        samples = [
            # (文本, 真实 prompt_tokens)
            ('这是一个测试文本', 6),
            ('测' * 10, 13),
            ('短消息', 5),
            ('a' * 50, 13),
            ('中' * 100, 103),
            ('混' * 60 + 'abc123' * 10, 93),
        ]
        for text, real in samples:
            with self.subTest(text=text[:16]):
                self.assertGreaterEqual(
                    ss.estimate_tokens(text), real,
                    f'低估了：估算 {ss.estimate_tokens(text)} < 真实 {real}')

    def test_never_under_counts_real_corpus_samples(self):
        """真实语料抽样（短文本档，真实打 API 标定）也不能低估。

        这批样本的最低 token/字符比是 **0.590**——短文本是最容易低估的一档，
        所以护栏必须在这档上仍不低于真实值。
        """
        # (字符数, CJK 字数, 真实 token) —— 取自本机真实聊天语料的短文本档
        samples = [
            (39, 28, 23), (51, 35, 32), (48, 36, 35),
            (55, 38, 40), (56, 34, 38),
        ]
        for chars, cjk, real in samples:
            text = '中' * cjk + 'a' * (chars - cjk)
            with self.subTest(chars=chars):
                self.assertGreaterEqual(
                    ss.estimate_tokens(text), real,
                    f'低估了：估算 {ss.estimate_tokens(text)} < 真实 {real}')

    def test_long_text_is_not_underestimated(self):
        """长文本是最容易撞 8K 的一档，朴素 len() 在这里低估约 30%。"""
        text = '中' * 500
        # 实测该样本真实 503 token；估算必须够高
        self.assertGreaterEqual(ss.estimate_tokens(text), 503)

    def test_monotonic(self):
        """更长的文本估算值不能更小（限速预判依赖这个性质）。"""
        prev = 0
        for n in (1, 10, 100, 500, 2000):
            cur = ss.estimate_tokens('测' * n)
            self.assertGreater(cur, prev)
            prev = cur


class SplitBatchesTest(unittest.TestCase):
    def test_zero_token_budget_falls_back_to_item_count(self):
        """max_tokens=0 时退化成纯按条数切（DashScope 那条老路行为不变）。"""
        batches = ss.split_batches(['a', 'b', 'c', 'd', 'e'], max_items=2, max_tokens=0)
        self.assertEqual(batches, [['a', 'b'], ['c', 'd'], ['e']])

    def test_respects_item_limit(self):
        batches = ss.split_batches(['x'] * 10, max_items=3, max_tokens=999999)
        self.assertTrue(all(len(b) <= 3 for b in batches))
        self.assertEqual(sum(len(b) for b in batches), 10)

    def test_respects_token_budget(self):
        """token 预算生效：每批估算 token 不超预算（单条超预算的除外，见下）。"""
        texts = ['中' * 200 for _ in range(20)]      # 每条约 236 token
        batches = ss.split_batches(texts, max_items=32, max_tokens=1000)
        self.assertGreater(len(batches), 1)
        for b in batches:
            total = sum(ss.estimate_tokens(t) for t in b)
            self.assertLessEqual(total, 1000)

    def test_oversized_item_becomes_its_own_batch(self):
        """一条超预算的文本必须单独成批——否则它会拖着同批的其他人一起 400。"""
        texts = ['短', '中' * 5000, '短2']
        batches = ss.split_batches(texts, max_items=32, max_tokens=1000)
        self.assertEqual(len(batches), 3)
        self.assertEqual(batches[1], ['中' * 5000])

    def test_no_content_lost(self):
        texts = ['a', '中' * 3000, 'b', 'c']
        batches = ss.split_batches(texts, max_items=32, max_tokens=500)
        flat = [t for b in batches for t in b]
        self.assertEqual(flat, texts, '分批不能丢条目也不能改顺序')


class TruncateToTokenBudgetTest(unittest.TestCase):
    def test_short_text_untouched(self):
        text = '正常长度的一段文字'
        out, cut = ss.truncate_to_token_budget(text, ss.MAX_INPUT_TOKENS)
        self.assertEqual(out, text)
        self.assertFalse(cut)

    def test_long_text_is_trimmed_below_budget(self):
        text = '中' * 20000
        out, cut = ss.truncate_to_token_budget(text, ss.MAX_INPUT_TOKENS)
        self.assertTrue(cut)
        self.assertLess(len(out), len(text))
        self.assertLessEqual(ss.estimate_tokens(out), ss.MAX_INPUT_TOKENS)

    def test_trimmed_text_stays_within_8k_context(self):
        """裁剪后必须真的落在 8K 以内——这是它存在的全部理由。"""
        text = '中' * 50000
        out, _ = ss.truncate_to_token_budget(text, ss.MAX_INPUT_TOKENS)
        self.assertLessEqual(ss.estimate_tokens(out), ss.MAX_INPUT_TOKENS)
        self.assertLess(ss.estimate_tokens(out), ss.SF_CONTEXT_TOKENS)

    def test_empty_text(self):
        out, cut = ss.truncate_to_token_budget('', ss.MAX_INPUT_TOKENS)
        self.assertEqual(out, '')
        self.assertFalse(cut)


class RateLimiterTest(unittest.TestCase):
    def test_first_call_never_waits(self):
        """窗口是空的，第一次不该等。"""
        rl = ss.RateLimiter(tpm_budget=1000, rpm_limit=100)
        t0 = time.monotonic()
        self.assertEqual(rl.wait_for(100), 0)
        self.assertLess(time.monotonic() - t0, 0.5)

    def test_waits_when_over_token_budget(self):
        """超 token 预算要等——这是限速器存在的理由。"""
        rl = ss.RateLimiter(tpm_budget=1000, rpm_limit=100, window=0.3)
        rl.record(950)
        waited = rl.wait_for(100)
        self.assertGreater(waited, 0, '超预算却没有等待，限速器形同虚设')
        self.assertLess(waited, 5, '等待不该无界')

    def test_waits_when_over_rpm_limit(self):
        rl = ss.RateLimiter(tpm_budget=10 ** 9, rpm_limit=3, window=0.3)
        for _ in range(3):
            rl.record(1)
        waited = rl.wait_for(1)
        self.assertGreater(waited, 0, '超 RPM 却没有等待')

    def test_window_slides(self):
        """窗口外的用量不算数——否则第一次调用就会被历史用量挡住。"""
        rl = ss.RateLimiter(tpm_budget=1000, rpm_limit=100, window=0.2)
        rl.record(900)
        time.sleep(0.35)
        self.assertEqual(rl.tokens_in_window(), 0, '过期用量没有被清掉')
        self.assertEqual(rl.wait_for(100), 0, '过期用量不该再触发等待')

    def test_record_accumulates_counters(self):
        rl = ss.RateLimiter(tpm_budget=10 ** 9, rpm_limit=10 ** 6)
        rl.record(100)
        rl.record(250)
        self.assertEqual(rl.total_tokens, 350)
        self.assertEqual(rl.total_requests, 2)


class ProviderConfigTest(unittest.TestCase):
    def test_siliconflow_declares_limits(self):
        cfg = ss.EMBEDDING_PROVIDERS['siliconflow']
        self.assertTrue(cfg.get('limit'), '硅基流动走免费档，必须声明限流护栏')
        self.assertEqual(cfg['rpm'], 2000)
        self.assertEqual(cfg['tpm_budget'], int(ss.SF_TPM * ss.TPM_SAFETY))
        self.assertLess(cfg['tpm_budget'], ss.SF_TPM, '预算必须留安全余量')

    def test_dashscope_has_no_free_tier_limits(self):
        """DashScope 是付费按量，不占免费档额度——不该套用免费档护栏。"""
        cfg = ss.EMBEDDING_PROVIDERS['dashscope']
        self.assertFalse(cfg.get('limit'))

    def test_batch_budget_below_context(self):
        """单批预算必须远小于 8K 上下文——超长条目才有空间被单独隔开。"""
        cfg = ss.EMBEDDING_PROVIDERS['siliconflow']
        self.assertLess(cfg['max_batch_tokens'], ss.SF_CONTEXT_TOKENS)


if __name__ == '__main__':
    unittest.main()
