// Extends app.json. PEEP_WEB_BASE is only set when the web export is served
// from a sub-path (the Vercel site puts it at /app); every other build is unchanged.
module.exports = ({ config }) => {
  const baseUrl = process.env.PEEP_WEB_BASE;
  return baseUrl ? { ...config, experiments: { ...config.experiments, baseUrl } } : config;
};
