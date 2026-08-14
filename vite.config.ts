import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

//Export the development and production build settings used by Vite
export default defineConfig({
  //Enable React transformation and Tailwind CSS processing
  plugins: [react(), tailwindcss()],

  //Force dependencies to use the same React and React DOM installations
  resolve: {
    dedupe: ["react", "react-dom"],
  },

  //Prebundle frequently imported libraries to speed up the development server
  optimizeDeps: {
    include: ["react", "react-dom", "react-dom/client", "react-router-dom", "framer-motion"],
  },

  //Forward local OpenF1 requests through Vite to avoid browser CORS restrictions
  server: {
    proxy: {
      //The browser calls Vite, and Vite forwards the request to OpenF1
      "/api/openf1": {
        //Send the request to the official OpenF1 API origin
        target: "https://api.openf1.org",
        changeOrigin: true,
        //Remove the local proxy prefix before sending the upstream request
        rewrite: (path) => path.replace(/^\/api\/openf1/, ""),
      },
    },
  },
});
