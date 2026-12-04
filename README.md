# AURUM STUDIO

ブラウザだけで動く、金属と木のDAW。インストール不要・ビルドなし。

**▶ https://aiueo98765.github.io/daw/**

## できること

| 画面 | 中身 |
|---|---|
| ライブラリ | 曲の一覧。曲ごとに刻印のメダル（アイコン）を付けられる |
| スタジオ | トラック・クリップ・ピアノロール・ミキサー。録音（オーディオ／MIDI）、ループ、メトロノーム、元に戻す、WAV 書き出し |
| アンプ | オーディオインターフェース（入力選択・ゲイン・メーター・ダイレクトモニター・出力先・遅延表示・チューナー・MIDI）、ペダルボード、アンプヘッド、キャビネット |
| コード | ワンタップでコード。押している間だけピアノ・ギター・ベースが鳴る。進行の試聴と書き込み |
| グランド | ガラスのグランドピアノ（Three.js）。PC キーボードや MIDI 鍵盤で弾ける |

PC キーボードで弾く：`A W S E D F T G Y H U J K O L P ;`、オクターブは `Z` / `X`。
ショートカット：`Space` 再生、`R` 録音、`L` ループ、`C` メトロノーム、`Ctrl+Z` 元に戻す、`Ctrl+S` 保存。

## 音について

楽器の音は実物の録音（生音サンプル）。合計 101 本・約 16MB を起動時に読み込む（読めなかった音だけ、内蔵の合成音で代わりに鳴らす）。

- 頭の無音を詰めて発音を遅らせない、長い録音は終わりをフェードして切る、音ごとの音量ムラをならす、を読み込み時にしている。
- 楽器ごとの音量は、アンプやコンプを通しても大きさが変わらないよう実測で合わせてある。
- 曲と録音はブラウザの中（IndexedDB）に保存される。サーバーには何も送らない。

### 入力（マイク・オーディオインターフェース）

- 「アンプ」画面の「入力を開く」で、ブラウザのマイク許可を求める。エコー除去・ノイズ抑制・自動音量は切ってある（楽器の音をそのまま録るため）。
- Bluetooth のイヤホン・スピーカーは音が 0.1〜0.3 秒遅れる。重ね録りは有線か、「録音補正」で合わせる。
- チューナーは部屋の雑音の大きさを覚えて、それより十分大きい音だけを測る。

## 手元で動かす

```
python scripts/serve.py 8580
```

http://127.0.0.1:8580 を開く（キャッシュさせない開発用サーバー）。ファイルを直したら `index.html` の `?v=` を上げると公開版でも古いファイルが残りにくい。

## クレジット

楽器の生音は、どれも [CC-BY 3.0](https://creativecommons.org/licenses/by/3.0/)。

| 楽器 | 録音 | 配布元 |
|---|---|---|
| グランドピアノ | Salamander Grand Piano（Yamaha C5）／作者 Alexander Holm | [Tonejs/audio](https://github.com/Tonejs/audio) |
| アコースティックギター | University of Iowa Electronic Music Studios | [nbrosowsky/tonejs-instruments](https://github.com/nbrosowsky/tonejs-instruments) |
| エレキギター | Karoryfer Samples | 同上 |
| エレキベース | Karoryfer Samples | 同上 |

詳しくは [samples/CREDITS.txt](samples/CREDITS.txt)。アプリ内ではライブラリ画面の下の「クレジット」。

3D 表示は [three.js](https://threejs.org/)（MIT）を CDN から読み込んでいる。

## ライセンス

コードは MIT（[LICENSE](LICENSE)）。`samples/` の音は上のとおり CC-BY 3.0 で、それぞれの作者に帰属する。
