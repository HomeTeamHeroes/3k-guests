// The pilot package copies only approved brand files. No campus artwork or starter photos.
export default ({ mode }) => (mode === 'pilot' ? { publicDir: false } : {})
