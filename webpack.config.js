const path = require("path");
const nodeExternals = require("webpack-node-externals");
// const BundleAnalyzerPlugin = require('webpack-bundle-analyzer').BundleAnalyzerPlugin;
const NODE_ENV = "development";

const client = {
  entry: path.join(__dirname, "src", "browser_sdk", "index.ts"),
  context: path.resolve(__dirname, "src", "browser_sdk"),
  target: "web",
  mode: NODE_ENV,
  devtool: "source-map",
  watch: false,
  plugins: [
    // new BundleAnalyzerPlugin({ analyzerMode: 'static' })
  ],
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "browser_sdk.js",
    library: {
      type: "umd",
    },
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: {
          loader: "ts-loader",
          options: {
            transpileOnly: false,
          },
        },
        exclude: (e) => {
          let file = e.replace(__dirname, '.');

          return file.match(/node_modules/)
        }
      },
    ],
  },
  resolve: {
    extensions: [".tsx", ".ts", ".js"],
  },
  optimization: {
    minimize: true,
  },
};

const server = {
  entry: path.join(__dirname, "src", "server", "index.ts"),
  context: path.resolve(__dirname, "src", "server"),
  mode: NODE_ENV,
  target: "node",
  // changesets is installed from GitHub, which npm 12 blocks by default. It is
  // bundled, so it can be a dev dependency and users of the package do not need it.
  externals: [nodeExternals({ allowlist: ['changesets'] }), 'pg-native'],
  watch: false,
  devtool: "source-map",
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "server.js",
    library: {
      type: "umd",
    },
  },
  resolve: {
    extensions: [".ts", ".js"],
  },
  module: {
    rules: [
      {
        test: /\.tsx?$/,
        use: {
          loader: "ts-loader",
          options: {
            transpileOnly: true
          },
        },
        exclude: (e) => {
          let file = e.replace(__dirname, '.');

          return file.match(/node_modules/)
        }
      },
    ],
  },
};

// The same SDK as an ES module, so ESM consumers (bundlers, <script type="module">)
// get the real default export instead of going through CommonJS interop.
const clientEsm = {
  ...client,
  output: {
    path: path.resolve(__dirname, "dist"),
    filename: "browser_sdk.mjs",
    library: {
      type: "module",
    },
  },
  module: {
    rules: [
      {
        ...client.module.rules[0],
        use: {
          loader: "ts-loader",
          options: {
            transpileOnly: false,
            // tsconfig emits CommonJS; webpack needs ES modules to see the
            // SDK's exports and re-export them from the bundle.
            compilerOptions: { module: "esnext" },
          },
        },
      },
    ],
  },
  experiments: {
    outputModule: true,
  },
};

module.exports = [server, client, clientEsm];
