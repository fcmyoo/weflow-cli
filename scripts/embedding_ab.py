#!/usr/bin/env python3
"""Embedding A/B 对比台：在**同一批题、同一份语料**上比较两个 embedding 服务。

为什么要独立脚本，而不是改 `recall_eval.py` 的 endpoint：
  · 公平对比要求 query 和文档**用同一个模型**嵌入。现有 vectors.npy 是阿里云 v4 嵌的；
    测 bge-m3 必须把全部文档也用 bge-m3 重嵌一遍，否则比的是"bge 的 query 打 v4 的库"，
    向量空间对不上，数字没有意义。
  · 所以它不落盘、不碰 output/.semantic_index —— 临时索引只在内存里，生产索引不会被污染。

指标口径完全复用 `recall_eval.py`（build_cases / metrics / rank_of），固定 seed=7，
保证 A/B 两边是同一批题。

用法：
  # A 边（阿里云，复用现有索引，秒出——用来证明脚本和 recall_eval 基线一致）
  python scripts/embedding_ab.py --provider dashscope --mode reuse --yes

  # B 边（硅基流动 bge-m3，需要把 key 放进环境变量，不写进配置文件）
  SILICONFLOW_API_KEY=xxx python scripts/embedding_ab.py --provider siliconflow --yes

  # 严格对照：两边都重嵌（最慢但最对称）
  python scripts/embedding_ab.py --provider dashscope --mode full --yes

关于 --yes：每一次都会调 embedding 服务（文本出境）。这一步必须有意识地确认。
"""
import argparse
import json
import os
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))

import recall_eval as re  # noqa: E402  复用造题与指标口径
ss = re.ss  # noqa: E402  已加载的 semantic_search 模块

SF_MODEL = 'BAAI/bge-m3'  # 报告里显示用的模型名；实际调用走 ss.get_embeddings(provider=...)


def get_key(provider: str) -> str:
    if provider == 'dashscope':
        return ss.get_dashscope_key(ss.load_config())
    key = os.environ.get('SILICONFLOW_API_KEY', '').strip()
    if not key:
        raise SystemExit(
            '缺少硅基流动 key。请放进环境变量后重跑：\n'
            '  SILICONFLOW_API_KEY=你的key python scripts/embedding_ab.py --provider siliconflow --yes\n'
            '（脚本刻意不把 key 写进配置文件，避免明文落盘。）'
        )
    return key


def embed(provider: str, texts: list[str], key: str, label: str) -> np.ndarray:
    print(f'[{label}] 嵌入 {len(texts)} 条…', file=sys.stderr)
    def progress(done, total, _batch):
        if done % 320 == 0 or done == total:
            print(f'  {done}/{total}', file=sys.stderr)
    # 显式传 provider，不让配置里的默认值悄悄影响 A/B —— 两边必须各走各家。
    vecs = ss.get_embeddings(texts, key, on_batch=progress, provider=provider)
    arr = np.asarray(vecs, dtype=np.float32)
    if arr.ndim != 2 or arr.shape[0] != len(texts):
        raise SystemExit(f'[{label}] 向量形状异常：{arr.shape}，期望 ({len(texts)}, ?)')
    zero = int(np.sum(np.all(arr == 0, axis=1)))
    if zero:
        raise SystemExit(f'[{label}] 有 {zero} 条全零向量——先查 key/限流，别拿这个结果下结论')
    print(f'[{label}] 形状 {arr.shape}，全零 0', file=sys.stderr)
    return arr


def aggregate(rows):
    covered = [r for r in rows if r['rank'] is not None]
    n = len(rows)
    out = {'n': n, 'n_covered': len(covered)}
    for k in ('hit@1', 'recall@1', 'recall@5', 'recall@10', 'mrr@10', 'ndcg@10'):
        out[k] = round(sum(r['metrics'][k] for r in rows) / n, 4) if n else 0.0
    return out


def main():
    ap = argparse.ArgumentParser(description='Embedding A/B 对比（同题同语料）')
    ap.add_argument('--provider', choices=('dashscope', 'siliconflow'), required=True)
    ap.add_argument('--mode', choices=('reuse', 'full'), default='reuse',
                    help='reuse=文档向量复用现有 v4 索引（仅 dashscope 且等价于基线）；'
                         'full=用本 provider 重嵌全部文档（bge-m3 必须走这条）')
    ap.add_argument('--records', type=int, default=30)
    ap.add_argument('--seed', type=int, default=7)
    ap.add_argument('--top-k', type=int, default=10)
    ap.add_argument('--rerank', action='store_true',
                    help='召回之上再跑一层决策模型重排（与生产 search() 同一条路）。'
                         'A/B 该带这一层比：用户看到的是重排后的顺序，不是裸召回。')
    ap.add_argument('--rerank-pool', type=int, default=ss.RERANK_CANDIDATES,
                    help='重排候选池（默认 %d）' % ss.RERANK_CANDIDATES)
    ap.add_argument('--json', action='store_true')
    ap.add_argument('--yes', action='store_true', help='确认文本出境调用 embedding')
    args = ap.parse_args()

    if not args.yes:
        raise SystemExit('这一步会调用 embedding 服务（文本出境）。确认后加 --yes。')
    if args.provider == 'siliconflow' and args.mode == 'reuse':
        raise SystemExit('bge-m3 不能复用 v4 索引（向量空间不同），请用 --mode full。')

    key = get_key(args.provider)
    meta = json.loads(ss.META_FILE.read_text(encoding='utf-8'))
    texts = [m.get('text') or '' for m in meta]
    cases, _groups = re.build_cases(meta, texts, args.records, args.seed)
    if not cases:
        raise SystemExit('没造出题，检查索引内容')
    print(f'题数 {len(cases)}（seed={args.seed}）', file=sys.stderr)

    if args.mode == 'reuse':
        vectors = np.load(ss.VECTORS_FILE, mmap_mode='r')
        if vectors.shape[1] != 1024:
            raise SystemExit(f'现有索引维度 {vectors.shape[1]}，不是 1024')
    else:
        vectors = embed(args.provider, texts, key, '文档')

    q_vecs = embed(args.provider, [c['query'] for c in cases], key, '问句')
    vectors = np.asarray(vectors, dtype=np.float32)
    rows = []
    for c, qv in zip(cases, q_vecs):
        q = np.asarray(qv, dtype=np.float32)
        nrm = np.linalg.norm(q)
        if nrm == 0:
            raise SystemExit('问句向量全零，终止')
        q = q / nrm
        sims = np.asarray(vectors @ q)
        order = [int(i) for i in np.argsort(sims)[::-1]]
        if args.rerank:
            # 与 `search()` / `recall_eval.py --rerank` 同一条路：先按契约重排，
            # 失败再退到对话模型。**两边必须都用同一个裁判**，否则比的是裁判不是 embedding。
            pool = [{**meta[i], '_idx': i, 'score': float(sims[i])}
                    for i in order[:args.rerank_pool]]
            ranked = ss.rerank_dispatch(c['query'], pool, ss.create_client(),
                                         pool_size=args.rerank_pool)
            order = [it['_idx'] for it in ranked] + list(order[args.rerank_pool:])
        rows.append({'form': c['form'], 'line': c['line'], 'query': c['query'],
                     'rank': re.rank_of(order, c['group']),
                     'metrics': re.metrics(re.rank_of(order, c['group']), args.top_k)})

    report = {
        'config': {'provider': args.provider, 'model': 'text-embedding-v4'
                   if args.provider == 'dashscope' else SF_MODEL,
                   'mode': args.mode, 'n_docs': len(texts), 'n_cases': len(cases),
                   'seed': args.seed, 'topK': args.top_k,
                   'rerank': args.rerank, 'rerankPool': args.rerank_pool if args.rerank else 0,
                   'rerankState': dict(ss.RERANK_STATE) if args.rerank else None},
        'overall': aggregate(rows),
        'byGroup': {},
    }
    for form in sorted({r['form'] for r in rows}):
        sel = [r for r in rows if r['form'] == form]
        report['byGroup'][form] = aggregate(sel)

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return
    print('%-8s %-22s %6s %7s %8s %8s %7s'
          % ('provider', '组', 'n', 'hit@1', 'recall@5', 'recall@10', 'mrr'))
    print('%-8s %-22s %6d %7.2f %8.2f %8.2f %7.2f'
          % (args.provider, 'overall', report['overall']['n'], report['overall']['hit@1'],
             report['overall']['recall@5'], report['overall']['recall@10'], report['overall']['mrr@10']))
    for name, m in report['byGroup'].items():
        print('%-8s %-22s %6d %7.2f %8.2f %8.2f %7.2f'
              % (args.provider, name, m['n'], m['hit@1'], m['recall@5'], m['recall@10'], m['mrr@10']))


if __name__ == '__main__':
    main()
