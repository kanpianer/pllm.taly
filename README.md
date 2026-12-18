# pllm Tally 测试版

这是 `pllm` 跑路线索的 Tally 方案测试仓库，不影响正式仓库 `kanpianer/pllm` 和正式网站。

## 当前链路

1. 网站右上角点击“跑路线索”，以弹窗打开 Tally 表单。
2. Tally 表单包含完整反馈字段、社交媒体帖子链接和公开同意项，不设人机验证，也不设证据图片上传。用户截图本表填写内容，连同证据图片一起发布到自己的社交媒体，再把帖子链接填回表单。昵称位于社交媒体帖子链接上方。除其他细节补充外，所有项目都必须填写。
3. GitHub Actions 每 15 分钟拉取已完成的 Tally 提交。
4. 同步脚本按 Tally submission ID 去重，校验必填项、公开同意、社交媒体链接域名和订阅更新结果。
5. 校验通过后在本仓库创建 Issue，并按机场状态打标签：已跑路为“已跑路”，服务暂不可用、客服失联、无法登录或订阅为“预警”，其余异常为“观察中 👀”，同时带“网站线索”和“待审核”。
6. 按上海时间计算，每天最多创建 20 个网站线索 Issue。超额提交留到次日处理。
7. 网站数据同步会同时拉取上游仓库和本仓库 Issue。本仓库线索以“网站线索”标签显示在网站列表和详情页，分类与 Issue 标签一致。新建网站线索后会自动触发网站数据同步。

Tally 表单：https://tally.so/r/VplxD6

表单 ID 写在 `src/data/tally-form.json`，同步工作流也固定使用 `VplxD6`。

## GitHub Actions 配置

仓库 Settings、Secrets and variables、Actions 中需要一个 Repository secret：

- `TALLY_API_KEY`：Tally API key

建 Issue 使用 GitHub Actions 自带令牌，不需要再填 GitHub 个人令牌。

手动测试同步：打开仓库 Actions，选择“同步 Tally 跑路线索”，点 Run workflow。没有新提交时，日志会显示已完成提交数、未同步数和当天已建 Issue 数。

## 本地开发

```bash
npm install
npm run test:tally
npm run build
npm run preview
```

同步脚本本地运行需要环境变量 `TALLY_API_KEY` 和 `GITHUB_TOKEN`。不要把任何 key 写进仓库。

## 已知限制

- Tally 免费版会显示 Made with Tally。
- Tally 免费版弹窗不能注入自定义脚本按钮，窗口外脚本在提交前也拿不到填写内容。当前不设复制模板和证据链接，用户截图本表内容并连同证据图片发到社交媒体。
- 同步脚本只校验社交媒体帖子链接域名，不核实帖子的作者、发布时间和内容是否与表单一致。
- 本仓库创建的 Issue 暂时不会自动进入看板数据。看板仍同步上游 `limbopro/Paolujichang` 的数据。
- 校验不通过的 Tally 提交不会建 Issue，原因会写在 Actions 日志里，原始提交仍保留在 Tally。

## 部署

静态站可部署到 Cloudflare Pages，构建命令为 `npm run build`，输出目录为 `dist`。测试项目名使用 `paolu-dashboard-taly-test`，不要部署到正式项目。
