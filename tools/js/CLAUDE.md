# 自作JSのソースを直したら、ビルドした結果もコミットする

`src/`のファイルを直したら、このディレクトリで`npm run build`し、できた`pub/assets/js/*.min.js`と`*.min.js.map`もコミットする。手順は`README.md`。

**Why:** pushの前のチェック（`.git-hook/pre-push`）がビルドし直して差分を見るので、コミットし忘れるとpushが止まる。`tools/js/node_modules`がない環境ではこのチェックが動かず、食い違ったままpushされる。
