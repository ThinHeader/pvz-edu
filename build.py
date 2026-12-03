# -*- coding: utf-8 -*-
"""把 src/ 下的 pvz-edu 改造版打包成单文件离线 HTML（图片全部 base64 内联）"""
import base64
import os
import re

SRC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'src')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '拼音拼读保卫战-植物大战僵尸版.html')

MIME = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
        '.gif': 'image/gif', '.svg': 'image/svg+xml', '.webp': 'image/webp',
        '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg'}


def data_uri(path):
    ext = os.path.splitext(path)[1].lower()
    with open(path, 'rb') as f:
        b = base64.b64encode(f.read()).decode('ascii')
    return 'data:%s;base64,%s' % (MIME.get(ext, 'application/octet-stream'), b)


def build_assets():
    root = os.path.join(SRC, 'images')
    entries = []
    for dirpath, _dirs, files in os.walk(root):
        for fn in sorted(files):
            full = os.path.join(dirpath, fn)
            rel = os.path.relpath(full, SRC).replace('\\', '/')
            entries.append((rel, data_uri(full)))
    # 只内联游戏实际使用的音频，原始音源不进入交付文件。
    music = os.path.join(SRC, 'audio', 'grasswalk.mp3')
    if os.path.exists(music):
        entries.append(('audio/grasswalk.mp3', data_uri(music)))
    tts_dir = os.path.join(SRC, 'audio', 'tts')
    if os.path.isdir(tts_dir):
        for fn in sorted(os.listdir(tts_dir)):
            if fn.endswith('.mp3') and not fn.endswith('.raw.mp3'):
                full = os.path.join(tts_dir, fn)
                rel = os.path.relpath(full, SRC).replace('\\', '/')
                entries.append((rel, data_uri(full)))
    entries.sort()
    js = ["/* assets.js — 图片与音频资源（base64 内联，离线可用） */",
          "'use strict';",
          "const ASSET = {"]
    for i, (k, v) in enumerate(entries):
        js.append("'%s':'%s'%s" % (k, v, ',' if i < len(entries) - 1 else ''))
    js.append("};")
    js.append("function A(p) { return ASSET[p] || p; }")
    return '\n'.join(js), len(entries)


def inline_css(text):
    def rep(m):
        rel = m.group(1)
        full = os.path.join(SRC, 'images', rel)
        return "url('%s')" % data_uri(full) if os.path.exists(full) else m.group(0)
    return re.sub(r"url\('\.\./images/([^']+)'\)", rep, text)


def main():
    html = open(os.path.join(SRC, 'index.html'), encoding='utf-8').read()
    assets_js, n = build_assets()

    # CSS 内联
    def css_sub(m):
        p = os.path.join(SRC, m.group(1))
        return '<style>\n' + inline_css(open(p, encoding='utf-8').read()) + '\n</style>'
    html, ncss = re.subn(r'<link rel="stylesheet" href="(css/[^"]+)">', css_sub, html)

    # JS 内联
    def js_sub(m):
        rel = m.group(1)
        if rel.endswith('assets.js'):
            return '<script>\n' + assets_js + '\n</script>'
        p = os.path.join(SRC, rel)
        code = open(p, encoding='utf-8').read()
        if '</script' in code:
            raise SystemExit('脚本内含 </script 字面量，需转义：' + rel)
        return '<script>\n' + code + '\n</script>'
    html, njs = re.subn(r'<script src="(js/[^"]+)"></script>', js_sub, html)

    # 头部注释
    html = html.replace('<head>', '<head>\n<!-- 单文件离线版 · 由 pvz-edu 框架改造：拼音拼对才能种植物 -->', 1)

    open(OUT, 'w', encoding='utf-8').write(html)
    size = os.path.getsize(OUT) / 1024 / 1024
    print('内联 CSS %d 个, JS %d 个, 图片 %d 张' % (ncss, njs, n))
    print('输出: %s (%.2f MB)' % (OUT, size))
    # 校验无外部引用
    bad = re.findall(r'(?:src|href)="((?:images|css|js)/[^"]+)"', html)
    print('外部引用:', bad if bad else '无')


if __name__ == '__main__':
    main()
