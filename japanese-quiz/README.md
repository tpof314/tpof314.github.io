# 日语选择题练习（第 5 期朗读训练营）

本压缩包里有两个版本的网页，用的是同一份题库 `quiz.json`（78 题）。

| 文件 | 说明 |
|---|---|
| `index.html` | 明亮可爱版，直接用浏览器打开 |
| `night/index.html` | 夜祭版（WebGL 水墨夜景、暖帘/翻页/鸟居转场），直接用浏览器打开 |
| `quiz.json` | 题库，含答案和解析 |
| `template.html`、`night/template.html` | 两个版本的网页模板，`__DATA__` 处填入题库 |
| `build_quiz.py` | 生成 `quiz.json` 的脚本 |

两个版本都需要联网加载字体；夜祭版在不支持 WebGL 的浏览器里会自动退回静态背景，功能不变。

## 修改题目后重新生成网页
编辑 `quiz.json` 后，在本文件夹运行：

```bash
python3 -c "
d=open('quiz.json',encoding='utf-8').read().replace('</','<\\\\/')
for t,o in [('template.html','index.html'),('night/template.html','night/index.html')]:
    open(o,'w',encoding='utf-8').write(open(t,encoding='utf-8').read().replace('__DATA__',d))
"
```
