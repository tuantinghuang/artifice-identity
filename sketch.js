// Import using the import map aliases
import * as THREE from 'three';
import { OrbitControls } from 'three/OrbitControls';
import GUI from 'lil-gui';
import * as opentype from 'opentype';

// ---------------------------
// Scene setup
// ---------------------------
let scene, camera, renderer, controls, gui;
let glyphs = [];
const numGlyphs = 3;
let letter = 'artifice';
let otFonts = [];
// Define paths for the fonts you want to load for each glyph.
// NOTE: You'll need to provide these font files in the 'assets' directory.
// For this example, we'll use Times New Roman for all, but you can change them.
const fontPaths = [
	'assets/Times-New-Roman.ttf', // Font for Glyph 1
	'assets/Times-New-Roman.ttf', // Font for Glyph 2
	'assets/Times-New-Roman.ttf', // Font for Glyph 3
	'assets/Times-New-Roman.ttf', // Font for Glyph 4
];
let connectingLines = [];
let gridHelper;
let sceneParams = {
	text: letter,
	zSpacing: 20,
	gridSize: 50,
	snapStrength: 0.0,
	wordBounds: { width: 0, height: 0 }, // Store word dimensions
	dotDensity: 0.0,
	outlineColor: '#d0d0d0ff', //
	showGrid: true,
	resetCamera: () => {
		// Reset camera to front view
		controls.reset();
		camera.position.set(0, 0, 800);
		camera.lookAt(0, 0, 0);
		// Also reset controls target
		controls.target.set(0, 0, 0);
	},
};

init();

function init() {
	scene = new THREE.Scene();
	scene.background = new THREE.Color(0xffffff);

	const aspect = window.innerWidth / window.innerHeight;
	const frustumSize = 1000;
	camera = new THREE.OrthographicCamera(
		(frustumSize * aspect) / -2,
		(frustumSize * aspect) / 2,
		frustumSize / 2,
		frustumSize / -2,
		1,
		100000, // Increased far plane to ensure grid is visible
	);
	camera.position.set(0, 0, 800);
	renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
	renderer.setSize(window.innerWidth, window.innerHeight);
	document.body.appendChild(renderer.domElement);

	controls = new OrbitControls(camera, renderer.domElement);

	const light = new THREE.DirectionalLight(0xffffff, 1);
	light.position.set(0, 0, 1000);
	scene.add(light);

	gui = new GUI();
	gui.add(sceneParams, 'text').name('Text').onChange(updateText);

	// --- Scene GUI Controls ---
	const sceneFolder = gui.addFolder('Scene Controls');

	gui
		.add(sceneParams, 'zSpacing', 0, 300, 1)
		.name('Z Spacing')
		.onChange(() => {
			for (let i = 0; i < glyphs.length; i++) {
				const g = glyphs[i];
				g.zOffset = i * sceneParams.zSpacing; // Update the source of truth
				g.mesh.position.z = i * sceneParams.zSpacing;
			}
			updateConnectingLines(); // Re-enable this
		});

	sceneFolder
		.add(sceneParams, 'gridSize', 10, 100, 1)
		.name('Grid Size')
		.onChange(updateGrid);
	sceneFolder
		.add(sceneParams, 'showGrid')
		.name('Show Grid')
		.onChange((value) => {
			if (gridHelper) {
				gridHelper.visible = value;
			}
		});
	sceneFolder
		.add(sceneParams, 'snapStrength', 0, 1, 0.01)
		.name('Snap Strength')
		.onChange(() => {
			// When snap strength changes, recompute all glyphs
			for (const glyph of glyphs) {
				computeGlyphVertices(glyph);
				updateGlyphMesh(glyph);
			}
			updateConnectingLines();
		});

	sceneFolder
		.add(sceneParams, 'dotDensity', 0, 1, 0.01)
		.name('Dot Density')
		.onChange(() => {
			// Recreate all glyphs to apply new density
			for (const glyph of glyphs) {
				updateGlyphMesh(glyph);
			}
		});

	sceneFolder
		.addColor(sceneParams, 'outlineColor')
		.name('Outline Color')
		.onChange(() => {
			for (const glyph of glyphs) {
				updateGlyphMesh(glyph);
			}
		});

	sceneFolder.add(sceneParams, 'resetCamera').name('Reset Camera');
	sceneFolder.add({ exportPNG }, 'exportPNG').name('Export PNG (9x6cm)');

	// --- Font Loading ---
	// Use Promise.all to wait for all fonts to be loaded before proceeding.
	const fontPromises = fontPaths.map(
		(path) =>
			new Promise((resolve, reject) => {
				opentype.default.load(path, (err, font) => {
					if (err) {
						console.error(`Font could not be loaded: ${path}`, err);
						reject(err);
					} else {
						resolve(font);
					}
				});
			}),
	);

	Promise.all(fontPromises).then((loadedFonts) => {
		otFonts = loadedFonts;
		calculateWordBounds(); // Calculate bounds based on the first font
		initGlyphs();
		updateGrid();
		initConnectingLines();
		animate();
	});

	window.addEventListener('resize', onWindowResize, false);
}

function updateText(value) {
	letter = value;
	calculateWordBounds();
	for (const glyph of glyphs) {
		computeGlyphVertices(glyph);
		updateGlyphMesh(glyph);
	}
	// Re-init connecting lines
	for (const line of connectingLines) {
		scene.remove(line);
		line.geometry.dispose();
		line.material.dispose();
	}
	connectingLines = [];
	initConnectingLines();
}

// ---------------------------
// Glyph setup (same as before)
// ---------------------------
function initGlyphs() {
	if (letter.length === 0) return;
	for (let i = 0; i < numGlyphs; i++) {
		let g = {
			zOffset: i * sceneParams.zSpacing,
			vertices: [],
			font: otFonts[i % otFonts.length], // Assign a font to the glyph
			mesh: null,
			params: {
				slant: 0.0,
				roundness: 0.0,
				contrast: 0.0,
				xHeight: 1.0,
			},
		};

		computeGlyphVertices(g);
		createGlyphMesh(g);
		glyphs.push(g);

		// Create a GUI folder for this glyph
		const glyphFolder = gui.addFolder(`Glyph ${i + 1}`);

		const update = () => {
			computeGlyphVertices(g);
			updateGlyphMesh(g);
			updateConnectingLines(); // Re-enable this
		};

		glyphFolder
			.add(g.params, 'slant', -0.5, 0.5, 0.01)
			.name('Slant')
			.onChange(update);
		glyphFolder
			.add(g.params, 'roundness', 0, 0.6, 0.01)
			.name('Roundness')
			.onChange(update);
		glyphFolder
			.add(g.params, 'contrast', -0.5, 0.5, 0.01)
			.name('Contrast')
			.onChange(update);
		glyphFolder
			.add(g.params, 'xHeight', 0.8, 1.2, 0.01)
			.name('X-Height')
			.onChange(update);
	}
}

function computeGlyphVertices(glyph) {
	let verts = [];
	glyph.letterVertexCounts = []; // Store how many vertices each letter has
	let currentX = 0;
	const kerning = 20; // Space between letters
	const allPaths = [];

	// Read all slider values at the beginning
	const slant = glyph.params.slant;
	const contrast = glyph.params.contrast;
	const xHeight = glyph.params.xHeight;
	const roundness = glyph.params.roundness;

	// First pass: get all paths and calculate total width
	let totalWidth = 0;
	let minY = Infinity,
		maxY = -Infinity;
	for (let i = 0; i < letter.length; i++) {
		const char = letter[i];
		const path = glyph.font.getPath(char, 0, 0, 400, {
			variation: { wght: 400 },
		});
		allPaths.push(path);
		const bbox = path.getBoundingBox();
		minY = Math.min(minY, bbox.y1);
		maxY = Math.max(maxY, bbox.y2);
		totalWidth += path.getBoundingBox().x2 - path.getBoundingBox().x1;
		if (i < letter.length - 1) {
			totalWidth += kerning;
		}
	}

	// Calculate the starting X to center the whole word
	currentX = -totalWidth / 2;
	// Calculate the Y offset to center the word vertically
	const yOffset = -(minY + maxY) / 2;

	// Second pass: process each path
	for (const path of allPaths) {
		const letterVerts = [];
		let lastPoint = { x: 0, y: 0 };
		const bbox = path.getBoundingBox();

		// This function will apply all transformations to a single point
		const transformPoint = (p) => {
			let x = p.x + currentX - bbox.x1; // Position letter horizontally
			let y = p.y + yOffset; // Apply vertical centering offset

			x += y * slant;
			x *= 1 - contrast;
			y *= 1 + contrast;
			y *= xHeight;

			// --- Snapping Logic ---
			if (sceneParams.snapStrength > 0) {
				const gridSize = sceneParams.gridSize;
				const nearestX = Math.round(x / gridSize) * gridSize;
				const nearestY = Math.round(y / gridSize) * gridSize;
				x =
					x * (1 - sceneParams.snapStrength) +
					nearestX * sceneParams.snapStrength;
				y =
					y * (1 - sceneParams.snapStrength) +
					nearestY * sceneParams.snapStrength;
			}

			return { x, y };
		};

		// Loop through each command in the path for this letter
		for (let cmd of path.commands) {
			if (cmd.type === 'M' || cmd.type === 'L') {
				const p = transformPoint(cmd);
				letterVerts.push(new THREE.Vector3(p.x, -p.y, 0));
				lastPoint = cmd;
			} else if (cmd.type === 'Q') {
				const p1 = { x: cmd.x1, y: cmd.y1 };
				const p2 = { x: cmd.x, y: cmd.y };
				p1.x = p1.x * (1 - roundness) + ((lastPoint.x + p2.x) / 2) * roundness;
				p1.y = p1.y * (1 - roundness) + ((lastPoint.y + p2.y) / 2) * roundness;
				const curve = new THREE.QuadraticBezierCurve3(
					new THREE.Vector3(
						transformPoint(lastPoint).x,
						-transformPoint(lastPoint).y,
						0,
					),
					new THREE.Vector3(transformPoint(p1).x, -transformPoint(p1).y, 0),
					new THREE.Vector3(transformPoint(p2).x, -transformPoint(p2).y, 0),
				);
				letterVerts.push(...curve.getPoints(20));
				lastPoint = cmd;
			} else if (cmd.type === 'C') {
				const p = transformPoint(cmd);
				letterVerts.push(new THREE.Vector3(p.x, -p.y, 0));
				lastPoint = cmd;
			}
		}
		verts.push(...letterVerts);
		glyph.letterVertexCounts.push(letterVerts.length);
		currentX += bbox.x2 - bbox.x1 + kerning;
	}

	glyph.vertices = verts;
}

function calculateWordBounds() {
	// Base the initial word bounds on the first font
	if (otFonts.length === 0 || letter.length === 0) return;

	let totalWidth = 0;
	let minY = Infinity,
		maxY = -Infinity;
	const kerning = 20;

	for (let i = 0; i < letter.length; i++) {
		const path = otFonts[0].getPath(letter[i], 0, 0, 400);
		const bbox = path.getBoundingBox();
		minY = Math.min(minY, bbox.y1);
		maxY = Math.max(maxY, bbox.y2);
		totalWidth += bbox.x2 - bbox.x1;
		if (i < letter.length - 1) {
			totalWidth += kerning;
		}
	}
	sceneParams.wordBounds.width = totalWidth;
	sceneParams.wordBounds.height = maxY - minY;
}

function createGlyphMesh(glyph) {
	const group = new THREE.Group();

	// 1. Original fill material
	const fillMaterial = new THREE.MeshBasicMaterial({
		color: 0xaaaaaa,
		//color: 0xf45f36,
		//color: 0xd3de29,
		transparent: true,
		opacity: 0.4,
		side: THREE.DoubleSide, // Render both sides of the plane
	});

	// 2. Material for the pink outline
	const outlineMaterial = new THREE.LineBasicMaterial({
		color: new THREE.Color(sceneParams.outlineColor),
	});

	// 3. Material for the mustard yellow dots on vertices
	const pointsMaterial = new THREE.PointsMaterial({
		color: 0x5674ca,
		size: 2,
		sizeAttenuation: false, // Keep dots a constant size on screen
	});

	let vertexOffset = 0;

	// Create fill and outline for each letter part
	for (const count of glyph.letterVertexCounts) {
		const letterVertices = glyph.vertices.slice(
			vertexOffset,
			vertexOffset + count,
		);

		// Create the filled shape
		const shape = new THREE.Shape();
		if (letterVertices.length > 0) {
			shape.moveTo(letterVertices[0].x, letterVertices[0].y);
			for (let i = 1; i < letterVertices.length; i++) {
				shape.lineTo(letterVertices[i].x, letterVertices[i].y);
			}
			shape.closePath(); // Ensure the shape is closed for filling
		}
		const fillGeometry = new THREE.ShapeGeometry(shape);
		const mesh = new THREE.Mesh(fillGeometry, fillMaterial);
		group.add(mesh);

		// Create the outline
		const outlineGeometry = new THREE.BufferGeometry().setFromPoints(
			letterVertices,
		);
		const line = new THREE.LineLoop(outlineGeometry, outlineMaterial); // Use LineLoop for a closed outline
		// group.add(line);

		vertexOffset += count;
	}

	// Create randomly sampled points
	const sampledVertices = glyph.vertices.filter(
		() => Math.random() < sceneParams.dotDensity,
	);
	const pointsGeometry = new THREE.BufferGeometry().setFromPoints(
		sampledVertices,
	);
	const points = new THREE.Points(pointsGeometry, pointsMaterial);
	group.add(points);

	group.position.z = glyph.zOffset;
	scene.add(group);
	glyph.mesh = group;
}

function updateGlyphMesh(glyph) {
	// For simplicity, we remove the old mesh and create a new one.
	// This is not performant for real-time updates but is the clearest way to show the change.
	scene.remove(glyph.mesh);
	createGlyphMesh(glyph);
}

// ---------------------------
// Connecting Lines Logic
// ---------------------------
function initConnectingLines() {
	if (glyphs.length < 2) return;

	const numVertices = glyphs[0].vertices.length;
	// Ensure all glyphs have the same number of vertices before proceeding
	for (let i = 1; i < glyphs.length; i++) {
		if (glyphs[i].vertices.length !== numVertices) {
			console.error('Cannot connect glyphs: vertex counts do not match.');
			return;
		}
	}

	const material = new THREE.LineBasicMaterial({
		color: 0xf45f36,
		//color: 0x5674ca,
		//color: 0x4b4b4b,
		// color: 0xed8087,
		transparent: true,
		opacity: 0.5,
	});

	// For each vertex index, create a line that connects all glyphs
	for (let i = 0; i < numVertices; i++) {
		let points = [];
		for (let j = 0; j < glyphs.length; j++) {
			const glyph = glyphs[j];
			// We need to create a new vertex that includes the glyph's zOffset
			const vertex = glyph.vertices[i].clone();
			vertex.z = glyph.mesh.position.z; // Use the mesh's current z position
			points.push(vertex);
		}

		const geometry = new THREE.BufferGeometry().setFromPoints(points);
		const line = new THREE.Line(geometry, material);
		scene.add(line);
		connectingLines.push(line);
	}
}

function updateConnectingLines() {
	if (connectingLines.length === 0) return;

	for (let i = 0; i < connectingLines.length; i++) {
		let points = [];
		for (let j = 0; j < glyphs.length; j++) {
			const glyph = glyphs[j];
			const vertex = glyph.vertices[i].clone();
			vertex.z = glyph.mesh.position.z; // Use the mesh's current z position
			points.push(vertex);
		}
		connectingLines[i].geometry.setFromPoints(points);
	}
}

function updateGrid() {
	if (gridHelper) {
		scene.remove(gridHelper);
	}
	const gridVisualSize = 10000; // A large number to make the grid appear infinite

	gridHelper = new THREE.GridHelper(
		gridVisualSize,
		gridVisualSize / sceneParams.gridSize, // The number of divisions
	);
	gridHelper.rotation.x = Math.PI / 2; // Rotate to be on the XY plane
	gridHelper.material.transparent = true;
	gridHelper.material.opacity = 0.25;
	gridHelper.visible = sceneParams.showGrid;
	scene.add(gridHelper);
}

function onWindowResize() {
	const aspect = window.innerWidth / window.innerHeight;
	const frustumSize = 1000; // Should match the size in init()
	camera.left = (frustumSize * aspect) / -2;
	camera.right = (frustumSize * aspect) / 2;
	camera.top = frustumSize / 2;
	camera.bottom = frustumSize / -2;
	camera.updateProjectionMatrix();

	renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
	requestAnimationFrame(animate);
	controls.update();
	renderer.render(scene, camera);
}

function exportPNG() {
	// 9cm x 6cm at 300 DPI
	// 9cm / 2.54 * 300 = 1063 px
	// 6cm / 2.54 * 300 = 709 px
	const width = 1063;
	const height = 709;

	// Save current state
	const prevSize = new THREE.Vector2();
	renderer.getSize(prevSize);
	const prevBackground = scene.background;
	const prevGridVisible = gridHelper ? gridHelper.visible : false;
	const prevLeft = camera.left;
	const prevRight = camera.right;
	const prevTop = camera.top;
	const prevBottom = camera.bottom;

	// Prepare for export
	scene.background = null; // Transparent background
	if (gridHelper) gridHelper.visible = false;
	renderer.setSize(width, height);

	// Adjust camera aspect ratio for the export size
	const aspect = width / height;
	const frustumSize = 1000;
	camera.left = (frustumSize * aspect) / -2;
	camera.right = (frustumSize * aspect) / 2;
	camera.top = frustumSize / 2;
	camera.bottom = frustumSize / -2;
	camera.updateProjectionMatrix();

	renderer.render(scene, camera);

	// Export
	const dataURL = renderer.domElement.toDataURL('image/png');
	const link = document.createElement('a');
	link.download = 'glyph_lattice.png';
	link.href = dataURL;
	link.click();

	// Restore state
	scene.background = prevBackground;
	if (gridHelper) gridHelper.visible = prevGridVisible;
	renderer.setSize(prevSize.width, prevSize.height);
	camera.left = prevLeft;
	camera.right = prevRight;
	camera.top = prevTop;
	camera.bottom = prevBottom;
	camera.updateProjectionMatrix();
	renderer.render(scene, camera);
}
