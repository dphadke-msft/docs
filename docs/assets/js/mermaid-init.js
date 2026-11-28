function resolvedTheme() {
	const mode = document.documentElement.getAttribute("data-bs-theme");
	if (mode === "dark" || mode === "light") {
		return mode;
	}
	return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

mermaid.initialize({
	startOnLoad: true,
	theme: resolvedTheme() === "dark" ? "dark" : "default",
});
