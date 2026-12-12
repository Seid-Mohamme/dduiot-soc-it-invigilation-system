/* Simple key/value store for system settings (Telegram bot token, chat id, ...) */
const { define, T } = require('../db/orm');
module.exports = define('Setting', 'settings', {
  key:      T.str({ unique: true, def: 'telegram' }),
  botToken: T.str({ def: '' }),
  chatId:   T.str({ def: '' }),
});
