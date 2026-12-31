# patches

`pnpm install` が依存パッケージに当てる修正です。対象は `pnpm-workspace.yaml` の `patchedDependencies` に書きます。

## hono@4.13.19

`hono/jsx/dom` で画面を外したり差し替えたりしたときの不具合を直します。

- 外した部品に `setState` が2回届くと、その部品が画面に再び現れ、effect も動く
- 次のフレームより前に部品を外すか依存値を変えると、effect の後片付けが失われる
- layoutEffect の中で `setState` すると、effect が2回動く
- 外した部品に `setState` が届くと、context の値が Provider の外に漏れる
- 親が `children` で受け取った部品を隠して再び表示すると更新が失われ、親だけを描画し直すと state が消える

画面を外す処理も速くします。子孫の要素を1つずつではなく、最上位の要素だけを DOM から切り離します。

### hono を更新するとき

1. `apps/iori/package.json` の版を上げ、`patchedDependencies` からこの patch を外して `pnpm install` を実行する
2. `pnpm --filter iori exec vitest --run src/ui/honoPatch.test.ts` を実行する
3. すべて通れば patch を削除する。落ちるテストがあれば、`pnpm patch hono` で新しい版に同じ修正を入れる

最上位の要素だけを切り離すテストだけが落ちる場合は、不具合ではなく速さの差です。長いホームから離れる時間を測ってから、patch を削除するかを決めます。
