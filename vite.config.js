export default {
  base: './',
  build: {
    chunkSizeWarningLimit: 650,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three/examples/jsm')) {
            return 'three-addons';
          }
          if (id.includes('node_modules/postprocessing')) {
            return 'postprocessing';
          }
          if (id.includes('node_modules/three')) {
            return 'three-core';
          }
          if (id.includes('node_modules/peerjs')) {
            return 'peerjs';
          }
          if (id.includes('node_modules/@supabase')) {
            return 'supabase';
          }
          if (id.includes('/src/tracks/calendar2026/') || id.includes('\\src\\tracks\\calendar2026\\')) {
            return 'tracks-calendar';
          }
          if (id.includes('/src/cars/') || id.includes('\\src\\cars\\')) {
            return 'cars-3d';
          }
          if (id.includes('/src/ui/') || id.includes('\\src\\ui\\')) {
            return 'ui-menus';
          }
          return undefined;
        },
      },
    },
  },
};
