import * as vscode from 'vscode';
import { MiniPanelProvider } from './provider';

export function activate(context: vscode.ExtensionContext): void {
  const provider = new MiniPanelProvider(context.extensionUri);

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(
      MiniPanelProvider.viewType,
      provider,
      { webviewOptions: { retainContextWhenHidden: true } }
    )
  );

  // Watch for configuration changes
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((e) => {
      if (e.affectsConfiguration('minipanel')) {
        provider.onConfigChange();
      }
    })
  );
}

export function deactivate(): void {}
