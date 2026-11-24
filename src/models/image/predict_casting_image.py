from pathlib import Path

import torch
import torch.nn as nn
from PIL import Image
from torchvision import models, transforms


PROJECT_ROOT = Path(__file__).resolve().parents[3]
MODEL_PATH = PROJECT_ROOT / "models" / "image" / "casting_resnet18.pt"

DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")


class CastingImagePredictor:

    def __init__(self):
        if not MODEL_PATH.exists():
            raise FileNotFoundError(f"CNN model not found: {MODEL_PATH}")

        checkpoint = torch.load(
            MODEL_PATH,
            map_location=DEVICE,
            weights_only=True,
        )

        self.class_names = checkpoint["class_names"]
        image_size = checkpoint["image_size"]

        self.model = models.resnet18(weights=None)
        self.model.fc = nn.Linear(
            self.model.fc.in_features,
            len(self.class_names),
        )

        self.model.load_state_dict(checkpoint["model_state_dict"])
        self.model.to(DEVICE)
        self.model.eval()

        self.transform = transforms.Compose([
            transforms.Resize((image_size, image_size)),
            transforms.ToTensor(),
            transforms.Normalize(
                mean=[0.485, 0.456, 0.406],
                std=[0.229, 0.224, 0.225],
            ),
        ])

    def predict(self, image):
        if isinstance(image, (str, Path)):
            image = Image.open(image)

        image = image.convert("RGB")
        tensor = self.transform(image).unsqueeze(0).to(DEVICE)

        with torch.no_grad():
            logits = self.model(tensor)
            probabilities = torch.softmax(logits, dim=1)[0]

        predicted_index = int(torch.argmax(probabilities).item())
        predicted_class = self.class_names[predicted_index]
        confidence = float(probabilities[predicted_index].item())

        return {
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
