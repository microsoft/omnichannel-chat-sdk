const { setTimeout: delay } = require("node:timers/promises");

async function checkAsset(url) {
	const attempts = 3;
	for (let attempt = 1; attempt <= attempts; attempt++) {
		let failure;
		try {
			const response = await fetch(url, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(20000) });
			if (response.status === 200) return;
			failure = `${url}: HTTP ${response.status}`;
			if (response.status !== 429 && response.status < 500) return failure;
		} catch (error) {
			failure = `${url}: ${error.message}`;
		}
		if (attempt === attempts) return failure;
		console.warn(`${failure}. Retrying in 5 seconds.`);
		await delay(5000);
	}
}

async function checkAmsCdn(origins, version) {
	if (!origins.length || !/^\d+\.\d+\.\d+$/.test(version)) {
		throw new Error("AMS requires regional origins and an exact stable version.");
	}
	const failures = [];
	for (const file of ["iframe.html", "iframe.min.js"]) {
		const results = await Promise.all(origins.map(origin => checkAsset(`${origin}/livechatwidget/amsclient/${version}/${file}`)));
		failures.push(...results.filter(Boolean));
	}
	if (failures.length) throw new Error(`AMS deployment check failed:\n${failures.join("\n")}`);
	console.log(`AMS ${version}: HTML and JavaScript returned HTTP 200 on ${origins.length} origins.`);
}

if (require.main === module) {
	const { regionBasedSupportedUrls } = require("../../lib/utils/AMSClientUtils.js");
	const version = require("../../package.json").dependencies["@microsoft/omnichannel-amsclient"];
	checkAmsCdn(regionBasedSupportedUrls, version).catch(error => {
		console.error(error.message);
		process.exitCode = 1;
	});
}

module.exports = { checkAmsCdn };
