# 日语选择题练习（第 5 期朗读训练营）

- `index.html`：网页 app，已内置全部题目，直接用浏览器打开即可使用（需联网加载字体）。
- `quiz.json`：题库（78 题，含答案和解析）。
- `template.html`：网页模板，`__DATA__` 处会填入题库。
- `build_quiz.py`：生成 `quiz.json` 的脚本。

## 修改题目后重新生成网页
编辑 `quiz.json` 后，在本文件夹运行：

```bash
python3 -c "d=open('quiz.json',encoding='utf-8').read();t=open('template.html',encoding='utf-8').read();open('index.html','w',encoding='utf-8').write(t.replace('__DATA__',d.replace('</','<\\\\/')))"
```
