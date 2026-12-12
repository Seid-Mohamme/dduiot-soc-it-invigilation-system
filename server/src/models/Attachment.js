/* Evidence files (medical certificates, letters, photos ...), stored in the database
   because Vercel / Netlify have no writable disk. Max 2.5 MB each. */
const { define, T } = require('../db/orm');
module.exports = define('Attachment', 'attachments', {
  filename:   T.str({ required: true }),
  mimeType:   T.str({ required: true }),
  size:       T.int({ required: true }),
  data:       T.bytes({ required: true }),                     // never returned in lists
  uploadedBy: T.ref('User', { required: true }),
  invigilator:T.ref('Invigilator', { def: null }),
  linked:     T.bool({ def: false }),                          // attached to a request / absence / report?
});
