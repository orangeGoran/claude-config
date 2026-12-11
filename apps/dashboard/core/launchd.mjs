/**
 * Gives the script path that a launchd plist starts (the second ProgramArguments string), or null
 * when the text has no such entry.
 */
export const plistScript = (xml) => {
  const m = /<key>ProgramArguments<\/key>\s*<array>\s*<string>[^<]*<\/string>\s*<string>([^<]*)<\/string>/.exec(String(xml));
  if (!m) return null;
  return m[1].replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
};

