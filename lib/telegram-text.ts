import { escapeTelegram } from './channel-post';

// Render a deliberately small formatting subset, escaping every literal first.
export function supportHtml(text:string) {
  return escapeTelegram(text).replace(/\*\*([^*\n]+)\*\*/g,'<b>$1</b>')
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g,'<i>$1</i>');
}
