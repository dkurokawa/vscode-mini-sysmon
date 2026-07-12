# Mini SysMon

[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![VSCode](https://img.shields.io/badge/VSCode-%3E%3D1.85.0-blue.svg)](https://code.visualstudio.com/)

Visual Studio Code 用の軽量システムメトリクスパネル。CPU、メモリ、ディスク、GPU、Ollama LLM のステータスをエディタ内で直接モニタリングできます。

[English](README.md)

![Screenshot](media/screenshot.png)

## 機能

- **CPU** — 合計使用率 + コア別内訳（macOS では powermetrics による高精度データ）
- **メモリ** — 使用率とプロセス別内訳のスタックバー表示
- **ディスク** — 使用量・空き容量・I/O 読み取り速度
- **GPU** — Apple Silicon (ioreg) および NVIDIA (nvidia-smi) の使用率
- **Ollama** — 実行中/インストール済み LLM モデルのステータス
- **テーマ** — 3つの組み込みテーマ + カスタム CSS 対応
- **省エネ** — パネル非表示時はメトリクス収集を自動停止

## インストール

### VSIX から（ローカル）

```bash
npm install
npm run compile
npx @vscode/vsce package
code --install-extension vscode-mini-sysmon-0.2.1.vsix
```

### マーケットプレイスから

準備中。

## 使い方

インストール後、下部パネルエリア（ターミナル・出力・デバッグコンソールの横）に **mini-sysmon** タブが表示されます。

デフォルトでは5秒ごとにメトリクスが更新されます。

## 設定

設定画面で「Mini SysMon」を検索:

| 設定項目 | デフォルト | 説明 |
|---------|-----------|------|
| `minipanel.updateInterval` | `5000` | 更新間隔（ミリ秒、1000〜60000） |
| `minipanel.theme` | `"default"` | テーマ: `default`, `minimal`, `vscode` |
| `minipanel.customThemePath` | `""` | カスタム CSS ファイルのパス |
| `minipanel.enableGpu` | `true` | GPU メトリクス収集の有効化 |
| `minipanel.enableOllama` | `true` | Ollama ステータスポーリングの有効化 |
| `minipanel.processBreakdownCount` | `2` | メモリオーバーレイに表示するプロセス数 |

## テーマ

| テーマ | 説明 |
|-------|------|
| **default** | ダークグラデーション背景 + 緑のアクセント + グロー効果 |
| **minimal** | フラット黒背景、装飾なし |
| **vscode** | エディタのカラーテーマに追従（`var(--vscode-*)` 変数使用） |

### カスタムテーマ

`minipanel.customThemePath` に CSS ファイルの絶対パスを指定してください。組み込みテーマの後に読み込まれるため、選択的にスタイルを上書きできます。

BEM クラスの一覧は `media/themes/default.css` を参照してください。

## プラットフォーム対応

| メトリクス | macOS | Linux | Windows |
|-----------|-------|-------|---------|
| CPU（合計） | os.cpus() delta | os.cpus() delta | os.cpus() delta |
| CPU（コア別） | powermetrics | os.cpus() | os.cpus() |
| メモリ | vm_stat + ps | /proc/meminfo + ps | os module + tasklist |
| ディスク | df + iostat | df + iostat | wmic logicaldisk |
| GPU | ioreg (Apple Silicon) | nvidia-smi | nvidia-smi |
| ロードアベレージ | os.loadavg() | os.loadavg() | 非対応 |
| Ollama | HTTP localhost:11434 | HTTP localhost:11434 | HTTP localhost:11434 |

## 開発

```bash
npm install
npm run watch    # ウォッチモード
# VSCode で F5 を押して Extension Development Host を起動
```

詳細は [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。

## ライセンス

[MIT](LICENSE)
