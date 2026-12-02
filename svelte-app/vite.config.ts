import adapterAuto from '@sveltejs/adapter-auto';
import adapterStatic from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// GitHub Pages build (GitHub Actions sets BASE_PATH, e.g. "/cardiac-ed-visualization"):
//   static files in build/, served under the repo name.
// Everywhere else (Vercel, local dev): adapter-auto at the site root, exactly as before.
const pages = !!process.env.BASE_PATH;

export default defineConfig({
	plugins: [
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},
			adapter: pages ? adapterStatic({ fallback: '404.html' }) : adapterAuto(),
			paths: { base: pages ? (process.env.BASE_PATH as `/${string}`) : '' }
		})
	]
});
