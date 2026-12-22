const fs = require("fs");
const path = require("path");

// Define the source and destination file paths
const sourceFile = path.join(__dirname, "..","src","external","aria");
const destinationFile = path.join(__dirname, "..","lib","external","aria");
console.log("Copying files");

// TypeScript does not emit the source declarations imported by lib/index.d.ts.
for (const file of ["config.d.ts", "response.d.ts"]) {
    fs.cpSync(path.join(__dirname, "..", "src", "types", file), path.join(__dirname, "..", "lib", "types", file));
}

fs.cp(sourceFile, destinationFile,{ recursive: true }, (err) => {
    if (err) {
        console.error("Error copying files", err);
    } else {
        console.log("Files copied successfully");
    }
});


