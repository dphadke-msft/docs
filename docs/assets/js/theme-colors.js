(function () {
	var ALLOWED = { blue: 1, orange: 1, green: 1, purple: 1 };
	var STORAGE_KEY = "mkdocs-accent";

	function getStoredAccent() {
		try {
			var val = localStorage.getItem(STORAGE_KEY);
			if (val && ALLOWED[val]) {
				return val;
			}
		} catch (e) {}
		return "blue";
	}

	function applyAccent(accent) {
		if (!ALLOWED[accent]) {
			accent = "blue";
		}
		document.documentElement.setAttribute("data-accent", accent);
		document.querySelectorAll("[data-accent-value]").forEach(function (btn) {
			var isSelected = btn.getAttribute("data-accent-value") === accent;
			btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
			var check = btn.querySelector(".fa-check");
			if (check) {
				check.classList.toggle("d-none", !isSelected);
			}
		});
	}

	function saveAccent(accent) {
		try {
			localStorage.setItem(STORAGE_KEY, accent);
		} catch (e) {}
	}

	var current = document.documentElement.getAttribute("data-accent");
	if (!current || !ALLOWED[current]) {
		current = getStoredAccent();
	}
	applyAccent(current);

	document.querySelectorAll("[data-accent-value]").forEach(function (btn) {
		btn.addEventListener("click", function () {
			var accent = btn.getAttribute("data-accent-value");
			if (!ALLOWED[accent]) {
				return;
			}
			saveAccent(accent);
			applyAccent(accent);
		});
	});

	window.addEventListener("storage", function (e) {
		if (e.key === STORAGE_KEY) {
			applyAccent(getStoredAccent());
		}
	});
})();
