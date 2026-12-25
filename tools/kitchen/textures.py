"""Draws the detail textures that no scan covers: cast iron, muscle, marbling, and crust.

Usage: python textures.py OUTPUT_DIR

Needs `numpy`, `scipy`, and `pillow`. Every texture repeats without a seam. The game decides the
colors, because they follow the heat model; these textures only hold shape and variation.
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.spatial import cKDTree


def periodic_noise(size, seed, wavelength, spread=0.5, stretch=1.0):
    """Noise with features of about `wavelength` pixels, longer along the columns by `stretch`."""
    rows, columns = np.meshgrid(np.fft.fftfreq(size), np.fft.fftfreq(size), indexing="ij")
    frequency = np.maximum(np.hypot(rows * stretch, columns), 1e-9)
    band = np.exp(-0.5 * (np.log(frequency * wavelength) / spread) ** 2)
    band[0, 0] = 0
    spectrum = np.fft.fft2(np.random.default_rng(seed).normal(size=(size, size)))
    noise = np.fft.ifft2(spectrum * band).real
    return noise / noise.std()


def layered_noise(size, seed, wavelength, octaves=5, gain=0.6):
    total = sum(periodic_noise(size, seed + i, wavelength / 2.1**i) * gain**i for i in range(octaves))
    return total / total.std()


def cells(size, count, seed, warp, warp_wavelength, stretch=1.0):
    """Cell pattern: distance to the nearest border in pixels, and one random value per cell."""
    random = np.random.default_rng(seed)
    side = max(2, round(count**0.5))
    grid = np.stack(np.meshgrid(np.arange(side), np.arange(side)), -1).reshape(-1, 2)
    points = (grid + random.uniform(0.02, 0.98, grid.shape)) / side
    values = random.uniform(size=len(points))
    shifts = np.array([(i, j) for i in (-1, 0, 1) for j in (-1, 0, 1)])
    tiled = (points[None] + shifts[:, None]).reshape(-1, 2)
    metric = np.array([1.0, 1.0 / stretch])
    y, x = np.meshgrid(np.arange(size) / size, np.arange(size) / size, indexing="ij")
    x = x + warp / size * layered_noise(size, seed + 50, warp_wavelength, 3)
    y = y + warp / size * layered_noise(size, seed + 60, warp_wavelength, 3)
    where = np.stack([x, y], -1).reshape(-1, 2) * metric
    distance, index = cKDTree(tiled * metric).query(where, k=2, workers=-1)
    nearest, second = (tiled * metric)[index[:, 0]], (tiled * metric)[index[:, 1]]
    border = (distance[:, 1] ** 2 - distance[:, 0] ** 2) / (2 * np.linalg.norm(second - nearest, axis=1))
    return border.reshape(size, size) * size, values[index[:, 0] % len(points)].reshape(size, size)


def step(low, high, value):
    t = np.clip((value - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def slopes(height, strength):
    """Slope to the right and up of a repeating height field, as normal map channels."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, 1, 0) - np.roll(height, -1, 0)) * strength
    length = np.sqrt(dx * dx + dy * dy + 1)
    return 0.5 - 0.5 * dx / length, 0.5 - 0.5 * dy / length


def save(path, *channels, quality=88):
    pixels = np.stack([np.clip(channel, 0, 1) for channel in channels], -1)
    Image.fromarray((pixels * 255 + 0.5).astype(np.uint8)).save(path, quality=quality, method=6)


def create_iron(output):
    """Slope of the pebbles that the sand mold left (red, green) and patches of seasoning (blue)."""
    size = 1024
    pebbles = np.maximum(periodic_noise(size, 1, 17, 0.32), -0.4) + 0.35 * periodic_noise(size, 2, 7, 0.4)
    waves = periodic_noise(size, 3, 90)
    save(output / "iron.webp", *slopes(pebbles + waves * 0.9, 0.3), 0.5 + 0.2 * layered_noise(size, 4, 400))


def create_muscle(output):
    """Cut muscle, 10 cm wide: slope (red, green) and tone (blue) of the fiber bundles."""
    size = 2048
    border, value = cells(size, 74**2, 11, 7, 70, 1.5)
    group_border, group_value = cells(size, 17**2, 12, 26, 260, 1.6)
    seam = 1 - step(0.4, 3.2, border)
    group_seam = 1 - step(0.8, 6.0, group_border)
    fine = periodic_noise(size, 13, 7, 0.45, 0.6)
    grain = periodic_noise(size, 14, 18, 0.5, 0.5)
    height = 3.2 * np.sqrt(np.clip(border / 13, 0, 1)) + 0.5 * fine + 0.55 * grain
    height += 2.2 * np.sqrt(np.clip(group_border / 40, 0, 1)) + 1.4 * layered_noise(size, 15, 150, 3)
    tone = 0.5 + 0.26 * (value - 0.5) + 0.16 * (group_value - 0.5) + 0.045 * fine + 0.05 * grain
    tone += 0.16 * seam * step(-0.6, 0.8, layered_noise(size, 16, 120, 3)) - 0.13 * group_seam
    save(output / "meat-muscle.webp", *slopes(height, 0.32), tone, quality=84)


def draw_veins(size, seed, count, length, width, density):
    """Branching lines that swell and taper. More of them start where `density` is high."""
    random = np.random.default_rng(seed)
    image = np.zeros((size, size), np.float32)
    chance = np.clip(density, 0, None) ** 1.5
    cumulative = np.cumsum(chance) / chance.sum()
    starts = np.searchsorted(cumulative, random.uniform(size=count))
    # Each entry: row, column, heading, length, width, and how many times it may still branch.
    queue = [
        (*divmod(int(start), size), random.normal(np.pi / 2, 0.5) + np.pi * random.integers(2),
         length * random.lognormal(-0.1, 0.5), width * random.lognormal(-0.15, 0.45), 2)
        for start in starts
    ]
    stride = 1.5
    while queue:
        row, column, heading, total, thick, branches = queue.pop()
        steps = max(4, int(total / stride))
        def wander(reach, amount):
            """Smooth random values that stay near zero, so a line never curls up."""
            noise = np.convolve(random.normal(size=steps + reach), np.ones(reach) / reach**0.5, "valid")
            return amount * noise[:steps]

        headings = heading + wander(34, 0.42) + wander(9, 0.3) + wander(3, 0.16)
        rows = row + np.cumsum(np.sin(headings)) * stride
        columns = column + np.cumsum(np.cos(headings)) * stride
        along = np.linspace(0, 1, steps)
        radii = thick * (1 - along) ** 0.7 * np.clip(1 + wander(20, 0.38) + wander(5, 0.16), 0.3, 2.4)
        if branches == 2:
            radii *= np.minimum(1, along * 6 + 0.1)
        for y, x, radius in zip(rows, columns, radii):
            reach = int(radius + 2)
            ys, xs = np.arange(int(y) - reach, int(y) + reach + 1), np.arange(int(x) - reach, int(x) + reach + 1)
            distance = np.hypot((ys - y)[:, None], (xs - x)[None])
            spot = np.clip((radius + 0.8 - distance) / (0.45 * radius + 1.2), 0, 1) * min(1, 0.4 + radius / 2)
            window = np.ix_(ys % size, xs % size)
            image[window] = np.maximum(image[window], spot)
        if branches:
            for _ in range(random.poisson(total / length * (2.6 if branches == 2 else 1.2))):
                i = random.integers(steps // 8, max(steps // 8 + 1, int(steps * 0.85)))
                queue.append((rows[i], columns[i], headings[i] + random.choice((-1, 1)) * random.uniform(0.35, 1.1),
                              total * random.uniform(0.2, 0.6), max(0.7, radii[i] * random.uniform(0.35, 0.75)),
                              branches - 1))
    return image


def create_marbling(output):
    """Fat between the bundles: main veins (red), fine threads (green), and slow noise (blue)."""
    size = 2048
    presence = layered_noise(size, 21, 520, 4, 0.55)
    veins = draw_veins(size, 22, 120, 230, 4.6, presence + 1.9)
    threads = draw_veins(size, 25, 1100, 70, 1.5, presence + 1.9)
    save(output / "meat-fat.webp", veins, threads, 0.5 + 0.18 * layered_noise(size, 29, 330, 5), quality=84)


def create_crust(output):
    """Seared surface, 7 cm wide: slope (red, green) and height (blue) of blisters and cracks."""
    size = 1536
    border, value = cells(size, 46**2, 31, 11, 90, 1.7)
    cracks = np.sqrt(np.clip(border / 15, 0, 1))
    crumbs = np.maximum(periodic_noise(size, 32, 13, 0.45), -0.6)
    grit = np.maximum(periodic_noise(size, 33, 6.5, 0.4), -0.3)
    lumps = layered_noise(size, 34, 210, 4, 0.62)
    height = 2.4 * cracks * (0.5 + value) + 0.75 * crumbs + 0.38 * grit + 2.3 * lumps
    normalized = (height - height.mean()) / height.std()
    save(output / "meat-crust.webp", *slopes(height, 0.36), 0.5 + 0.19 * normalized, quality=86)


def create_foam(output):
    """Bubbles, 5 cm wide: slope of the domes (red, green) and one random value each (blue)."""
    size = 1024
    random = np.random.default_rng(41)
    height, slope_x, slope_y = (np.zeros((size, size)) for _ in range(3))
    identity = np.zeros((size, size))
    radii = np.sort(4.5 + 46 * random.uniform(size=5200) ** 6)[::-1]
    taken = np.zeros((size, size), bool)
    for radius in radii:
        for _ in range(12):
            cx, cy = random.uniform(0, size, 2)
            if not taken[int(cy), int(cx)]:
                break
        else:
            continue
        reach = int(radius) + 1
        rows = np.arange(int(cy) - reach, int(cy) + reach + 1)
        columns = np.arange(int(cx) - reach, int(cx) + reach + 1)
        dy, dx = np.meshgrid((rows - cy) / radius, (columns - cx) / radius, indexing="ij")
        dome = np.sqrt(np.clip(1 - dx * dx - dy * dy, 0, None)) * radius
        area = np.ix_(rows % size, columns % size)
        wins = dome > height[area]
        for target, value in ((height, dome), (slope_x, dx), (slope_y, -dy)):
            target[area] = np.where(wins, value, target[area])
        identity[area] = np.where(wins, random.uniform(0.08, 1), identity[area])
        taken[area] |= dx * dx + dy * dy < 0.8
    save(output / "foam.webp", 0.5 + 0.5 * slope_x, 0.5 + 0.5 * slope_y, identity, quality=93)


def main() -> None:
    output = Path(sys.argv[1])
    output.mkdir(parents=True, exist_ok=True)
    for create in (create_iron, create_muscle, create_marbling, create_crust, create_foam):
        create(output)


if __name__ == "__main__":
    main()
