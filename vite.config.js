// The pilot package includes approved brand files and wordmarks, without map artwork or starter photos.
export default ({ mode }) => (mode === 'pilot' ? { publicDir: false } : {})
