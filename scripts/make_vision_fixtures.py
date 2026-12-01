"""生成视觉能力测试素材（bench_vision.ts 用）。

**为什么需要它**：视觉模型的质量差异常常出现在**极端输入**上——
密集小字、超长数字串、真实截图、极小字号。这些素材手写容易出错，
所以**用代码生成**——图里的每个字都有确定的正确答案，判分才能自动化。

生成物（默认写到 `tmp_viz/`）：
- `d1_dense.png`   12 行密集中文小字
- `d2_tiny.png`    16px 极小字号三行
- `d3_ultra.png`   10 行密排 + 19 位账号 + 18 位订单号 + 20 位编号
- `vframe_*.png`   视频的 3 帧（数字 1→2→3，红球左→右）

`real_chat_1.png`（真实微信截图）**不由此脚本生成**——它从本机微信库里取，
由 `scripts/read_image.py` 负责。
"""

import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.getcwd(), 'tmp_viz')
FONT = 'C:/Windows/Fonts/msyh.ttc'


def f(size):
    return ImageFont.truetype(FONT, size)


# ---- D1 密集小字：12 行，混合中文/数字/字母 ----
def dense():
    rows = [
        '工单编号 GD-2026-1108-A3',
        '客户名称 宜宾市蜀南电力设备有限公司',
        '联系人 王建国  139****6621',
        '安装地址 四川省宜宾市叙州区柏溪街道',
        '设备型号 SG-380K/11-TX  额定容量 380kVA',
        '出厂编号 SN8837261A',
        '投运日期 2025-11-08  验收人 刘晓峰',
        '合同金额 ￥186,400.00  已付 ￥120,000.00',
        '质保期限 36 个月  到期日 2028-11-07',
        '巡检周期 每 90 天一次  下次 2026-02-06',
        '备注：#6 柜温升偏高，需复测',
        '签章编号 SEAL-2026-004417',
    ]
    img = Image.new('RGB', (760, 420), (255, 255, 255))
    d = ImageDraw.Draw(img)
    for i, line in enumerate(rows):
        d.text((20, 14 + i * 32), line, fill=(15, 15, 15), font=f(21))
    p = os.path.join(OUT, 'd1_dense.png')
    img.save(p)
    return p, rows


# ---- D2 小字号：同内容但极小字 ----
def tiny():
    rows = ['CODE: XK-4471-B', 'TOTAL: 9987.50', 'DATE: 2026-12-01']
    img = Image.new('RGB', (420, 130), (255, 255, 255))
    d = ImageDraw.Draw(img)
    for i, line in enumerate(rows):
        d.text((16, 12 + i * 38), line, fill=(0, 0, 0), font=f(16))
    p = os.path.join(OUT, 'd2_tiny.png')
    img.save(p)
    return p, rows


# ---- D3 视频帧：数字 1→2→3，球从左到右 ----
def video_frames():
    frames = []
    for i, n in enumerate([1, 2, 3]):
        img = Image.new('RGB', (480, 360), (30, 30, 40))
        d = ImageDraw.Draw(img)
        d.text((200, 40), str(n), fill=(255, 220, 0), font=f(120))
        x = 60 + i * 150
        d.ellipse([x, 200, x + 80, 280], fill=(220, 60, 60))
        p = os.path.join(OUT, f'vframe_{i}.png')
        img.save(p)
        frames.append(p)
    return frames


if __name__ == '__main__':
    p, rows = dense()
    print(p, '|', len(rows), '行')
    p2, r2 = tiny()
    print(p2, '|', r2)
    for f3 in video_frames():
        print(f3)

    # 合成视频：3 帧（数字 1→2→3，红球左→右），供 bench 测 video_url
    import subprocess
    mp4 = os.path.join(OUT, 'test_seq.mp4')
    subprocess.run([
        'ffmpeg', '-y', '-framerate', '1', '-i', os.path.join(OUT, 'vframe_%d.png'),
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-vf', 'scale=480:360', mp4,
    ], check=True, capture_output=True)
    print(mp4, '|', os.path.getsize(mp4), 'bytes')


def ultra():
    """更狠：20 行密排 + 20 位数字 + 易混字符"""
    rows = [
        '1  SN-7788-XK-4471-B  2026-12-01',
        '2  账号 6222021234567890123',
        '3  金额 ￥1,234,567.89',
        '4  联系人 赵小明  13800001111',
        '5  地址 浙江省杭州市余杭区文一西路969号',
        '6  订单 OD202612019876543210',
        '7  备注 A1B2C3D4E5F6G7H8',
        '8  经办 李四  2026-12-01 15:04',
        '9  状态 已核销  金额 ￥0.00',
        '10 编号 00000000000000000001',
    ]
    img = Image.new('RGB', (820, 360), (255, 255, 255))
    d = ImageDraw.Draw(img)
    for i, line in enumerate(rows):
        d.text((16, 10 + i * 33), line, fill=(10, 10, 10), font=f(20))
    p = os.path.join(OUT, 'd3_ultra.png')
    img.save(p)
    return p, rows
