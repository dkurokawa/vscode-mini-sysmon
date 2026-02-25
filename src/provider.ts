import * as vscode from 'vscode';
import { MetricsCollector } from './metrics/collector';
import { ThemeManager } from './themes/manager';
import type { SystemMetrics } from './metrics/types';

export class MiniPanelProvider implements vscode.WebviewViewProvider {
  public static readonly viewType = 'minipanel.metricsView';

  private view?: vscode.WebviewView;
  private collector: MetricsCollector;
  private themeManager: ThemeManager;

  constructor(private readonly extensionUri: vscode.Uri) {
    this.themeManager = new ThemeManager(extensionUri);

    const config = vscode.workspace.getConfiguration('minipanel');
    this.collector = new MetricsCollector({
      onUpdate: (metrics) => this.sendMetrics(metrics),
      interval: config.get('updateInterval', 5000),
      enableGpu: config.get('enableGpu', true),
      enableOllama: config.get('enableOllama', true),
    });
  }

  public resolveWebviewView(
    webviewView: vscode.WebviewView,
    _context: vscode.WebviewViewResolveContext,
    _token: vscode.CancellationToken
  ): void {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri],
    };

    webviewView.webview.html = this.getHtml(webviewView.webview);

    // Start metrics collection on webview ready message
    webviewView.webview.onDidReceiveMessage((msg) => {
      if (msg.type === 'ready') {
        this.collector.start();
      }
    });

    // Toggle collection based on visibility
    webviewView.onDidChangeVisibility(() => {
      if (webviewView.visible) {
        this.collector.start();
      } else {
        this.collector.stop();
      }
    });

    webviewView.onDidDispose(() => {
      this.collector.dispose();
    });
  }

  /** Handle configuration changes */
  public onConfigChange(): void {
    const config = vscode.workspace.getConfiguration('minipanel');
    this.collector.updateConfig({
      interval: config.get('updateInterval', 5000),
      enableGpu: config.get('enableGpu', true),
      enableOllama: config.get('enableOllama', true),
    });

    // Rebuild HTML on theme change
    if (this.view) {
      this.view.webview.html = this.getHtml(this.view.webview);
    }
  }

  private sendMetrics(metrics: SystemMetrics): void {
    if (this.view?.visible) {
      this.view.webview.postMessage({ type: 'metricsUpdate', data: metrics });
    }
  }

  private getHtml(webview: vscode.Webview): string {
    const nonce = getNonce();
    const themeCssUri = this.themeManager.getThemeCssUri(webview);
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'main.js')
    );
    const customCss = this.themeManager.getCustomCss();

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <link rel="stylesheet" href="${themeCssUri}">
  ${customCss ? `<style nonce="${nonce}">${customCss}</style>` : ''}
</head>
<body>
  <div class="minipanel">
    <div class="mp-metrics">
      <!-- CPU -->
      <div class="mp-metric mp-metric--has-overlay" id="mp-cpu-section">
        <div class="mp-metric__overlay mp-cpu-cores" id="mp-cpu-cores"></div>
        <div class="mp-metric__header">
          <span class="mp-metric__label">CPU</span>
          <span class="mp-metric__value" id="mp-cpu-value">0%</span>
        </div>
        <div class="mp-metric__bar">
          <div class="mp-metric__bar-fill" id="mp-cpu-bar"></div>
        </div>
      </div>

      <!-- GPU -->
      <div class="mp-metric mp-metric--has-overlay mp-metric--hidden" id="mp-gpu-section">
        <div class="mp-tooltip" id="mp-gpu-tooltip"></div>
        <div class="mp-metric__overlay mp-breakdown" id="mp-gpu-breakdown"></div>
        <div class="mp-metric__header">
          <span class="mp-metric__label">GPU</span>
          <span class="mp-metric__value" id="mp-gpu-value">0%</span>
        </div>
        <div class="mp-metric__bar">
          <div class="mp-metric__bar-fill" id="mp-gpu-bar"></div>
        </div>
      </div>

      <!-- Memory -->
      <div class="mp-metric mp-metric--has-overlay" id="mp-mem-section">
        <div class="mp-tooltip" id="mp-mem-tooltip"></div>
        <div class="mp-metric__overlay mp-breakdown" id="mp-mem-breakdown"></div>
        <div class="mp-metric__header">
          <span class="mp-metric__label">MEM</span>
          <span class="mp-metric__value" id="mp-mem-value">0%</span>
        </div>
        <div class="mp-metric__bar mp-metric__bar--stacked" id="mp-mem-bar"></div>
      </div>

      <!-- Disk -->
      <div class="mp-metric mp-metric--has-overlay" id="mp-disk-section">
        <div class="mp-metric__overlay mp-breakdown" id="mp-disk-breakdown"></div>
        <div class="mp-metric__header">
          <span class="mp-metric__label">DISK</span>
          <span class="mp-metric__value" id="mp-disk-value">0%</span>
        </div>
        <div class="mp-metric__bar">
          <div class="mp-metric__bar-fill" id="mp-disk-bar"></div>
        </div>
      </div>
    </div>

    <div class="mp-footer">
      <span class="mp-footer__text" id="mp-last-update">--:--:--</span>
    </div>
  </div>

  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

function getNonce(): string {
  let text = '';
  const possible = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  for (let i = 0; i < 32; i++) {
    text += possible.charAt(Math.floor(Math.random() * possible.length));
  }
  return text;
}
