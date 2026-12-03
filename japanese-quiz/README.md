# 日语选择题练习（第 5 期朗读训练营）

| 文件 | 说明 |
|---|---|
| `index.html` | 网页（夜祭版）。不含题目，打开时读取同一文件夹里的 `quiz.json` |
| `quiz.json` | 题库，目前 4 篇课文、109 题，含答案和解析 |
| `build_quiz.py` | 生成 `quiz.json` 的脚本（题目都写在里面） |
| `bright/` | 旧的明亮版网页，题目内置在网页里，只有前 3 篇的 78 题 |

## 换题库
直接替换 `quiz.json` 即可，网页不用改。课文列表、课文标题、题目数量都会按题库自动显示。

## 打开网页的方式
- **放到网站上**（推荐）：把 `index.html` 和 `quiz.json` 一起上传到同一个目录，打开网址即可。
- **在自己电脑上预览**：在本文件夹打开终端，运行 `python3 -m http.server 8000`，再用浏览器打开 http://localhost:8000 。
- **直接双击 `index.html`**：浏览器出于安全限制不允许网页自动读取 `quiz.json`，页面会显示"选择题库文件"按钮，选中 `quiz.json` 就能正常使用。

## 题库格式（quiz.json）
```json
{
  "meta": { "course": "第 5 期朗读训练营", "seal": "五期", "types": { "reading": "读音/朗读", "...": "..." } },
  "questions": [
    { "id": "L4-Q01", "lesson": 4, "lesson_title": "新宿駅で乗り換え", "type": "reading",
      "question": "「乗換口」怎么读？",
      "options": { "A": "…", "B": "…", "C": "…", "D": "…" }, "answer": "B",
      "explanation": "…" },
    { "id": "L4-Q24", "lesson": 4, "lesson_title": "新宿駅で乗り換え", "type": "cloze",
      "passage": "A：…（①）…\nB：…（②）…",
      "blanks": [ { "no": 1, "options": { "A": "…", "B": "…", "C": "…", "D": "…" }, "answer": "C" } ],
      "explanation": "…" }
  ]
}
```
- `type` 可选：`reading` 读音、`meaning` 词义、`grammar` 语法、`fill` 单句填空、`cloze` 完形填空、`translation` 翻译。
- 完形填空的空格在 `passage` 里写成 `（①）`、`（②）`……，数量要和 `blanks` 一致。
- 格式有误时，网页会提示是哪几道题出了问题。
