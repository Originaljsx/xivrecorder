import 'webpack-dev-server';
import path from 'path';
import CopyPlugin from 'copy-webpack-plugin';
import CssMinimizerPlugin from 'css-minimizer-webpack-plugin';
import HtmlWebpackPlugin from 'html-webpack-plugin';
import MiniCssExtractPlugin from 'mini-css-extract-plugin';
import TsconfigPathsPlugin from 'tsconfig-paths-webpack-plugin';
import { EnvironmentPlugin, type Configuration } from 'webpack';
import { dependencies as externals } from './release/app/package.json';

const root = (...parts: string[]) => path.join(__dirname, ...parts);

const config = (
  _env: unknown,
  { mode }: { mode: 'development' | 'production' },
): Configuration[] => {
  const dev = mode === 'development';
  // The dev build is as deep as the real one, for the paths in the app.
  const outDir = (name: string) =>
    dev ? root('dev', name) : root('release/app/dist', name);
  const base: Configuration = {
    mode,
    devtool: dev ? 'inline-source-map' : 'source-map',
    stats: 'errors-only',
    resolve: {
      extensions: ['.js', '.json', '.ts', '.tsx'],
      plugins: [new TsconfigPathsPlugin()],
    },
    module: {
      rules: [
        {
          test: /\.tsx?$/,
          loader: 'ts-loader',
          options: {
            transpileOnly: true,
            compilerOptions: { module: 'esnext', moduleResolution: 'bundler' },
          },
        },
        // Excalidraw imports roughjs without file extensions.
        { test: /\.js$/, resolve: { fullySpecified: false } },
        {
          test: /\.css$/,
          use: [MiniCssExtractPlugin.loader, 'css-loader', 'postcss-loader'],
        },
        { test: /\.(woff2?|ttf|png|mp3)$/, type: 'asset/resource' },
      ],
    },
  };
  return [
    {
      ...base,
      name: 'main',
      target: 'electron-main',
      entry: { main: './src/main/main.ts', preload: './src/main/preload.ts' },
      output: {
        path: outDir('main'),
        clean: !dev,
        library: { type: 'commonjs2' },
      },
      externals: Object.keys(externals),
      node: { __dirname: false },
      // fluent-ffmpeg and main.ts read these.
      plugins: [
        new EnvironmentPlugin({ DEBUG_PROD: false, FLUENTFFMPEG_COV: '' }),
      ],
    },
    {
      ...base,
      name: 'renderer',
      target: 'web',
      entry: './src/renderer/index.tsx',
      output: {
        path: outDir('renderer'),
        filename: 'renderer.js',
        clean: true,
      },
      optimization: { minimizer: ['...', new CssMinimizerPlugin()] },
      performance: { hints: false },
      plugins: [
        new MiniCssExtractPlugin({ filename: 'style.css' }),
        new HtmlWebpackPlugin({ template: './src/renderer/index.ejs' }),
        new CopyPlugin({ patterns: ['src/ccstats/public'] }),
      ],
      devServer: { port: 1212 },
    },
  ];
};

export default config;
