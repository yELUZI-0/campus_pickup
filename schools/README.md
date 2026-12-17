# 学校模块

每个学校一个文件夹，里面放校徽、颜色、校训、取餐点和楼栋。其他代码不含任何学校的内容。

## 切换学校

打开 `index.html`，改这一行里的文件夹名：

```html
<script src="schools/ustc/school.js"></script>
```

- `ustc`：中国科学技术大学
- `default`：通用版，没有校徽

## 添加一个学校

1. 复制 `default` 文件夹，改成新名字，例如 `abc`。
2. 修改里面的 `school.js`：`dir` 要写成 `schools/abc/`，再改名称、颜色、取餐点和楼栋。取餐点不写 `method` 时，由下单的同学自己选取餐方式。
3. 有校徽就放进文件夹，在 `emblem` 里写文件名。校徽一般受版权保护，使用前要取得学校同意。
4. 把 `index.html` 里的文件夹名改成 `abc`。

`icon-192.png`、`icon-512.png` 和 `manifest.webmanifest` 是添加到手机主屏幕时用的图标和名称，也可以换。
