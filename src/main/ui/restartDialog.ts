/**
 * Simple restart confirmation dialog
 */
import { showOverlayMessageBox } from './windowZManager.js';

export interface RestartDialogOptions {
  title?: string;
  message?: string;
  detail?: string;
}

export async function showRestartDialog(options: RestartDialogOptions = {}): Promise<boolean> {
  const result = await showOverlayMessageBox({
    type: 'question',
    buttons: ['Restart Overlay', 'Later'],
    defaultId: 0,
    cancelId: 1,
    title: options.title ?? 'Overlay Restart Required',
    message: options.message ?? 'Settings updated',
    detail: options.detail ?? 'The overlay will restart to apply your changes.\n\nYour game will NOT be affected.'
  });

  return result.response === 0;
}
