const js = require("@eslint/js");

module.exports = [
  {
    files: ["app.js", "src/**/*.js", "scripts/**/*.js", "tests/**/*.js"],
    ...js.configs.recommended,
    languageOptions: {
      sourceType: "commonjs",
      globals: {
        AbortSignal: "readonly",
        __dirname: "readonly",
        Buffer: "readonly",
        Response: "readonly",
        URL: "readonly",
        URLSearchParams: "readonly",
        clearTimeout: "readonly",
        console: "readonly",
        fetch: "readonly",
        module: "readonly",
        process: "readonly",
        require: "readonly",
        setTimeout: "readonly",
      },
    },
  },
];
