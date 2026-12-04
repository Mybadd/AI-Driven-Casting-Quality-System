"""Portable forward pass for the compact casting-photo CNN."""
from pathlib import Path

import numpy as np
from numpy.lib.stride_tricks import sliding_window_view
from PIL import Image, ImageOps


COMPACT_MODEL_PATH = Path(__file__).resolve().parents[3] / "models/image/casting_surface_cnn.npz"
CLASSES = ("def_front", "ok_front")
IMAGE_SIZE = 128
ARCHITECTURE = "casting-surface-cnn-v1"
# (output channels, kernel size, stride, max-pool after ReLU)
BLOCKS = ((12, 5, 2, True), (24, 3, 1, True), (36, 3, 1, True), (48, 3, 1, False))


def oriented_rgb(image: Image.Image) -> Image.Image:
    if image.getexif().get(274, 1) != 1:
        image = ImageOps.exif_transpose(image)
    if image.has_transparency_data:
        rgba = image.convert("RGBA")
        alpha = rgba.getchannel("A")
        if not alpha.getbbox():
            raise ValueError("The photograph contains no visible pixels.")
        background = Image.new("RGB", rgba.size, "white")
        background.paste(rgba, mask=alpha)
        return background
    return image if image.mode == "RGB" else image.convert("RGB")


def input_pixels(image: Image.Image) -> np.ndarray:
    gray = oriented_rgb(image).convert("L").resize((IMAGE_SIZE, IMAGE_SIZE), Image.Resampling.BILINEAR)
    return np.asarray(gray, dtype=np.float32)[None, :, :] / 255


class SurfaceCNN:
    def __init__(self, source):
        with np.load(source, allow_pickle=False) as checkpoint:
            if checkpoint["architecture"].item() != ARCHITECTURE or tuple(checkpoint["classes"]) != CLASSES:
                raise ValueError("Unrecognized casting surface CNN checkpoint.")

            def weights(key, shape):
                array = checkpoint[key]
                if array.shape != shape or array.dtype != np.float32 or not np.isfinite(array).all():
                    raise ValueError(f"Invalid surface CNN weights: {key}")
                return array

            in_channels = 1
            self.blocks = []
            for i, (out, kernel, stride, pool) in enumerate(BLOCKS):
                self.blocks.append((
                    weights(f"kernel_{i}", (out, in_channels, kernel, kernel)),
                    weights(f"bias_{i}", (out,)), stride, pool,
                ))
                in_channels = out
            self.head = weights("head", (len(CLASSES), in_channels))
            self.bias = weights("head_bias", (len(CLASSES),))

    def forward(self, pixels):
        """Return logits and the spatial contribution to each logit before the final bias."""
        x = pixels
        for weights, bias, stride, pool in self.blocks:
            channels, _, k, _ = weights.shape
            pad = k // 2
            padded = np.pad(x, ((0, 0), (pad, pad), (pad, pad)))
            windows = sliding_window_view(padded, (k, k), axis=(1, 2))[:, ::stride, ::stride]
            _, height, width, _, _ = windows.shape
            patches = windows.transpose(1, 2, 0, 3, 4).reshape(height * width, -1)
            convolved = patches @ weights.reshape(channels, -1).T + bias
            x = np.maximum(convolved, 0).T.reshape(channels, height, width)
            if pool:
                x = x.reshape(channels, height // 2, 2, width // 2, 2).max(axis=(2, 4))
        maps = (self.head @ x.reshape(x.shape[0], -1)).reshape(len(CLASSES), *x.shape[1:])
        return maps.mean(axis=(1, 2)) + self.bias, maps

    def predict(self, image):
        logits, maps = self.forward(input_pixels(image))
        exp = np.exp(logits - logits.max())
        probabilities = exp / exp.sum()
        target = int(logits.argmax())
        support = np.maximum(maps[target] - maps[1 - target], 0)
        if support.max() > 0:
            support /= support.max()
        return probabilities, {
            "width": support.shape[1],
            "height": support.shape[0],
            "values": support.flatten().astype(float).round(4).tolist(),
            "target": CLASSES[target],
        }
