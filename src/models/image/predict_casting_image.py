import hashlib
from pathlib import Path

from PIL import Image

if __package__:
    from .surface_cnn import CLASSES, COMPACT_MODEL_PATH, IMAGE_SIZE, SurfaceCNN, oriented_rgb
else:  # Keep the original direct-script invocation working.
    from surface_cnn import CLASSES, COMPACT_MODEL_PATH, IMAGE_SIZE, SurfaceCNN, oriented_rgb


PROJECT_ROOT = Path(__file__).resolve().parents[3]
MODEL_PATH = PROJECT_ROOT / "models" / "image" / "casting_resnet18.pt"


class CastingImagePredictor:

    def __init__(self):
        self.compact = None
        if COMPACT_MODEL_PATH.is_file():
            with COMPACT_MODEL_PATH.open("rb") as source:
                self.sha256 = hashlib.file_digest(source, "sha256").hexdigest()
                source.seek(0)
                self.compact = SurfaceCNN(source)
            self.class_names = list(CLASSES)
            self.image_size = IMAGE_SIZE
            self.name = "Casting surface CNN"
            return
        if not MODEL_PATH.is_file():
            raise FileNotFoundError("Prepare the compact casting CNN or provide a trained ResNet-18 checkpoint.")

        import torch
        from torchvision import models, transforms

        self.device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
        with MODEL_PATH.open("rb") as source:
            self.sha256 = hashlib.file_digest(source, "sha256").hexdigest()
            source.seek(0)
            checkpoint = torch.load(source, map_location=self.device, weights_only=True)

        self.class_names = checkpoint["class_names"]
        if sorted(self.class_names) != sorted(CLASSES):
            raise ValueError("Unexpected casting image class labels.")
        self.image_size = checkpoint["image_size"]
        if type(self.image_size) is not int or not 1 <= self.image_size <= 2048:
            raise ValueError("Invalid casting image input size.")
        self.name = "ResNet-18"

        self.model = models.resnet18(weights=None)
        self.model.fc = torch.nn.Linear(
            self.model.fc.in_features,
            len(self.class_names),
        )

        self.model.load_state_dict(checkpoint["model_state_dict"])
        self.model.to(self.device)
        self.model.eval()

        self.transform = transforms.Compose([
            transforms.Resize((self.image_size, self.image_size)),
            transforms.ToTensor(),
            transforms.Normalize(
                mean=[0.485, 0.456, 0.406],
                std=[0.229, 0.224, 0.225],
            ),
        ])

    def predict(self, image):
        if isinstance(image, (str, Path)):
            with Image.open(image) as opened:
                return self.predict(opened)
        activation = None
        if self.compact is not None:
            probabilities, activation = self.compact.predict(image)
        else:
            import torch
            tensor = self.transform(oriented_rgb(image)).unsqueeze(0).to(self.device)
            with torch.inference_mode():
                probabilities = self.model(tensor).softmax(dim=1)[0].cpu().numpy()

        predicted_index = int(probabilities.argmax())
        predicted_class = self.class_names[predicted_index]
        confidence = float(probabilities[predicted_index].item())

        return {
            "model": {
                "name": self.name, "input_size": self.image_size,
                "classes": self.class_names, "sha256": self.sha256,
            },
            **({"activation_map": activation} if activation is not None else {}),
            "predicted_class": predicted_class,
            "visual_status": (
                "VISUAL_DEFECT_INDICATED"
                if predicted_class == "def_front"
                else "NO_OBVIOUS_VISUAL_DEFECT"
            ),
            "confidence": round(confidence, 4),
            "confidence_percent": round(confidence * 100, 2),
            "class_probabilities": {
                name: round(float(probabilities[index].item()), 4)
                for index, name in enumerate(self.class_names)
            },
            "interpretation": (
                "The image shows a visual pattern classified as defective. "
                "Further engineering inspection is recommended."
                if predicted_class == "def_front"
                else
                "No obvious visible defect was detected by the model. "
                "This does not establish that the casting is defect-free."
            ),
            "limitations": (
                "This model classifies visible appearance only. "
                "It does not confirm internal defects or their root causes."
            ),
        }


if __name__ == "__main__":
    import sys

    if len(sys.argv) != 2:
        print(
            "Usage: python predict_casting_image.py "
            "path/to/casting_image.jpeg"
        )
        raise SystemExit(1)

    predictor = CastingImagePredictor()
    result = predictor.predict(sys.argv[1])

    for key, value in result.items():
        print(f"{key}: {value}")
