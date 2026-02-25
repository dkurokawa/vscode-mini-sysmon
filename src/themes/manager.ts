import * as vscode from 'vscode';
import * as fs from 'fs';

export class ThemeManager {
  constructor(private readonly extensionUri: vscode.Uri) {}

  /** Get the CSS URI for the selected built-in theme */
  getThemeCssUri(webview: vscode.Webview): vscode.Uri {
    const config = vscode.workspace.getConfiguration('minipanel');
    const themeName = config.get<string>('theme', 'default');
    return webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'media', 'themes', `${themeName}.css`)
    );
  }

  /** Read custom CSS file content; returns null if not configured or on read failure */
  getCustomCss(): string | null {
    const config = vscode.workspace.getConfiguration('minipanel');
    const customPath = config.get<string>('customThemePath', '');
    if (!customPath) { return null; }
    try {
      return fs.readFileSync(customPath, 'utf8');
    } catch {
      console.warn(`[MiniPanel] Custom theme file not found: ${customPath}`);
      return null;
    }
  }
}
