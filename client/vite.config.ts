import {defineConfig} from 'vite';
export default defineConfig({
 publicDir:false,
 build:{outDir:'../viewer',emptyOutDir:false,sourcemap:false,modulePreload:{polyfill:false},rollupOptions:{
  external:['three'],
  output:{paths:{three:'./vendor/three.module.js'},entryFileNames:'office.js',assetFileNames:'office.[ext]'},
 }},
});
