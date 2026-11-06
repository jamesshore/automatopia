# Prerequisites to run tests or local server

prebuild_marker=node_modules/.npm-install

if [ ! -f "$prebuild_marker" ] || [ package.json -nt "$prebuild_marker" ] ||
	[ package-lock.json -nt "$prebuild_marker" ] ||
	{ [ -f .npmrc ] && [ .npmrc -nt "$prebuild_marker" ]; }; then
	npm install || exit 1
	touch "$prebuild_marker" || exit 1
fi
