# spgo-auto

SplashGo!(スプラトゥーンの大会)の予選で、配信 Station ごとの対戦グラフィックを自動で更新する NodeCG バンドル。NodeCG のサーバー 1 台をすべての Station で共有する。

合意済みの仕様は `docs/spec.md` にある(git の管理外)。手元にあるときは、設計に関わる変更の前に読む。

## ルール

- 認証情報: `data/credentials/` 配下のファイルはプログラムに読ませて使う。値を確かめたいときも、ファイルを読むスクリプトを書いて実行し、出力に値を出さない。
- コミット: 意味のある単位で分ける。メッセージは日本語で簡潔に 1 行。本文と `Co-Authored-By` は付けない。
- コメント: コードは名前と構造で意図を伝える。コメントは、コードから読み取れない理由があるときだけ 1 行で書く。
- ドキュメント: 書いたら yomiyasu スキルを適用する。適用は Opus のサブエージェントに任せる。
- 表記: 画面と文書では「Station」「WAVE」「ブラウザソース」と書く。タブ名は「各Station設定」とする。Station と番号の間には半角空白を入れる(「Station 1」)。
- 依存の更新: TypeScript は 6.0 系、Rollup は 4 系に留める。typescript-eslint と Rollup のプラグインが、それより新しいメジャーバージョンに対応していない(2026-12 時点)。
- フォント: Noto Sans JP を使う。グラフィックはフォントを同梱し(`@fontsource/noto-sans-jp`)、ダッシュボードは Google Fonts から読み込む(`dashboard.css`)。
- git の管理外: `plan.md`、`docs/`、`cfg/`、`data/credentials/`、`data/station-tokens.json`、`obs/assets/`(旗の参照画像)、OBS のシーンコレクション(ひな型、例、生成物)。

## 状態の持ち方

- Station 番号がそのまま識別子になる(レプリカントのキー、URL の `station`、トークン)。Station は 2 つで 1 ブロックを担当し、配信設備があるのは奇数番号だけ。配信 Station の一覧は `streamStations(streamStationCount)` で得る。
- Station の状態を変えるのはサーバーだけ。ブラウザーは `stationCommand` メッセージを送り、拡張が `src/domain/stationState.ts` の `applyCommand` に通して結果を保存する。
- いまの状態を基準にする操作(`adjustWin`、`swap`、`step`)を送るときは、押したときに見えていた状態(`shownState`)を `seen` に入れる。サーバーの状態と違うかを拡張が `isOutdated` で判定し、違えば断る。
- `src/domain/` は NodeCG にも時計にも依存しない純粋な関数で、Vitest の対象。振る舞いを変えるときは、先にここのテストを書く。
- 勝利数はカードのチーム順で持つ。アルファ・ブラボーの入れ替えは `swapped` フラグで表し、勝利数の配列は動かさない。
- WAVE の「反映済み」は保存しない。割り当てと Station の `blockId` を比べて毎回求める(`isReflected`、`currentWaves`)。
- 表示するチーム名と選手名は、`applySheet` が start.gg の値(`startggName`、`startggPlayers`)とシートから毎回作り直し、その上に `applyTeamEdits` が手動の修正(`teamEdits`)を重ねる。表示を変えるときは、対応づけの規則(`matchTeams`)、「設定」の手動指定、手動の修正のどれかを変える。手動指定(`sheetData.overrides`)はシートの行番号ではなくリーダーの名前(`players[0]`)で持つ。
- WAVE の名前は入力されたもの(`name`)だけを保存する。`name` がなければ、`waveName` と `finalsTabs` が `label` から自動の名前を作る。
- 決勝トーナメントの試合は `finals` レプリカントに持つ。Station への割り振りは start.gg のステーション番号(百の位が WAVE、下 2 桁が Station)から決め、ラウンドごとのまとまりは `finalsGroups` が作る。カードはブロックを持たず、キーは `finals:` で始まる。画面で選び直した割り振りは `finalsOverrides` に持ち、`effectiveSets` が start.gg の割り振りに重ねる。まとまりの ID は start.gg のフェーズの ID を含むので、別の大会で選び直した割り振りは混ざらない。
- 決勝トーナメントに手で追加した WAVE は `finalsWaves` に持ち、start.gg から作る `finalsGroups` とは分ける。画面と拡張は、この 2 つをまとめた `FinalsTab` を使い、Station に入る試合を `tabSets` で求める。別の大会を取得したとき(`isSameTournament` が偽のとき)は、拡張が `finalsWaves` を空にする。
- start.gg とシートの取得は複数の画面から重ねて始まることがある。結果を保存する前に、あとから始まった取得に追い越されていないかを `src/extension/latest.ts` で確かめる。
- OBS の検出は `POST /api/stations/<Station 番号>/result` で受ける。Station ごとのトークン(`X-Station-Token` ヘッダー)で認証し、トークンはサーバーが起動時に `data/station-tokens.json` へ生成する。`pnpm simulate` がこのエンドポイントに模擬送信する。

## NodeCG の落とし穴

- レプリカントから読んだ値は、複製してから使う。同じオブジェクトを 2 つのレプリカントに入れると NodeCG が例外を投げ、プロセスが終了する。複製には `src/extension/stations.ts` の `snapshot` を使う。
- ブラウザーでは `useReplicant` フック経由で読む。NodeCG は部分更新を同じオブジェクトに書き込むので、フックが通知のたびに複製して React に渡している。
- 切断中に送ったメッセージは、socket.io が溜めておき、再接続したときにまとめて送る。ダッシュボードの画面は `ConnectionGuard` で包む。これにより、切断中は操作できなくなり、切断した時点で未送信のメッセージは捨てられる。画面からの `sendMessage` は、切断すると返事が来ないので、`untilDisconnected` で包む。
- NodeCG はダッシュボードのタブを題名の文字順に並べ、`package.json` の `dashboardPanels` の順番は使わない。そのため、題名の先頭に付けた半角空白の数で並びを決めている(多いほど左)。空白は画面に出ない。
- ビルドし直したら NodeCG を再起動する。ダッシュボードの HTML は起動時に読み込まれ、古いファイル名を参照し続ける。
- `src/schemas/index.ts` から `Schema` で終わる名前で export するのは、レプリカントのスキーマだけ。ビルドがその名前で `schemas/*.json` を生成し、NodeCG が同名のレプリカントに適用する。
- 保存済みの値がスキーマに合わないと、NodeCG は既定値で置き換える。スキーマを変えるときは、動いている Station の状態が消えることを前提にする。Zod を更新したときは、生成される `schemas/*.json` の意味が変わっていないことを確かめる。
- バンドル設定(`cfg/spgo-auto.json`)は全ブラウザーに配信される。秘密の値は環境変数か `data/credentials/` に置く。
- `pnpm dev` の画面は同じ PC のブラウザーでしか開けない。ほかの PC や OBS から確かめるときは `pnpm build` と `pnpm start` を使う。
- WSL2 では操作のたびにサーバーが 0.3〜0.9 秒止まる。NodeCG がレプリカントを SQLite に同期保存し、WSL2 のディスクではコミット 1 回に約 0.2 秒かかるため。コードの問題ではない。この PC では `pnpm start:mem` で起動する。このコマンドはデータベースをメモリ上に置くので往復が 3 ミリ秒になり、終了時に `db` をディスクのものへ戻す。メモリ上の内容は WSL の終了で消える。
- この PC の壁時計は約 30 秒ごとに約 3 秒ずつ先へ飛ぶ。サーバーは経過秒数(無視秒数、保持秒数)を壁時計で測るので、秒数を縮めて検証するときは、比べる 2 つの秒数に 5 秒以上の差を付ける。

## 設定がないときの動き

`cfg/spgo-auto.json` がなければ、配信 Station の数を 16 として起動する。「設定」の start.gg の URL が空で大会データもないときは、サンプルのブロックを読み込む。実データで試すときは、「設定」に `https://www.start.gg/tournament/splashgo-14/event/turf-war` を保存し、「中央管理」で取得する。
