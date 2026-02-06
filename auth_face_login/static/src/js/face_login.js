/** @odoo-module **/

import { rpc } from "@web/core/network/rpc";
import publicWidget from "@web/legacy/js/public/public_widget";

const MODEL_URL = "/auth_face_login/static/src/js/weights";

publicWidget.registry.faceLogin = publicWidget.Widget.extend({
    selector: ".face_login_link",
    events: {
        click: "_onclick",
    },

    async _onclick(ev) {
        ev.preventDefault();

        this.isRecognitionActive = true;
        this.currentStream = null;
        this.noMatchCount = 0;
        this.labeledDescriptors = [];

        try {
            // ===============================
            // 1️⃣ Overlay wrapper (centered)
            // ===============================
            this.cameraWrapper = document.createElement("div");
            this.cameraWrapper.className = "face-camera-wrapper";
            document.body.appendChild(this.cameraWrapper);

            // ===============================
            // 2️⃣ Video element
            // ===============================
            this.video = document.createElement("video");
            this.video.autoplay = true;
            this.video.playsInline = true;
            this.cameraWrapper.appendChild(this.video);

            // ===============================
            // 3️⃣ Load face-api.js
            // ===============================
            if (!window.faceapi) {
                await new Promise((resolve, reject) => {
                    const script = document.createElement("script");
                    script.src = "/auth_face_login/static/src/js/face-api.min.js";
                    script.onload = resolve;
                    script.onerror = reject;
                    document.body.appendChild(script);
                });
            }

            // ===============================
            // 4️⃣ Load models
            // ===============================
            await Promise.all([
                faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
                faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
                faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
                faceapi.nets.faceExpressionNet.loadFromUri(MODEL_URL),
            ]);

            // ===============================
            // 5️⃣ Start camera
            // ===============================
            this.currentStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: "user" },
                audio: false,
            });

            this.video.srcObject = this.currentStream;

            await new Promise((resolve) => {
                this.video.onloadedmetadata = () => {
                    this.video.play();
                    resolve();
                };
            });

            // ===============================
            // 6️⃣ Fetch employee faces
            // ===============================
            const employees = await rpc("/auth/face/employee_challenge");
            if (!employees || !employees.length) {
                alert("No employee face data");
                this.stopCamera();
                return;
            }

            // ===============================
            // 7️⃣ Build descriptors
            // ===============================
            for (const emp of employees) {
                const img = document.createElement("img");
                img.src = `data:image/jpeg;base64,${emp.image}`;
                img.style.display = "none";
                document.body.appendChild(img);

                await new Promise((res, rej) => {
                    img.onload = res;
                    img.onerror = rej;
                });

                const detection = await faceapi
                    .detectSingleFace(img)
                    .withFaceLandmarks()
                    .withFaceDescriptor();

                if (detection) {
                    const labeled = new faceapi.LabeledFaceDescriptors(
                        emp.login,
                        [detection.descriptor]
                    );

                    this.labeledDescriptors.push({
                        descriptor: labeled,
                        token: emp.token,
                        password: emp.password,
                    });
                }

                img.remove();
            }

            if (!this.labeledDescriptors.length) {
                alert("Failed to read face descriptors");
                this.stopCamera();
                return;
            }

            // ===============================
            // 8️⃣ Face matcher
            // ===============================
            this.faceMatcher = new faceapi.FaceMatcher(
                this.labeledDescriptors.map((e) => e.descriptor),
                0.4
            );

            // ===============================
            // 9️⃣ Canvas (hidden)
            // ===============================
            const canvas = faceapi.createCanvasFromMedia(this.video);
            canvas.style.display = "none";
            document.body.appendChild(canvas);

            const displaySize = {
                width: this.video.videoWidth,
                height: this.video.videoHeight,
            };

            faceapi.matchDimensions(canvas, displaySize);

            // ===============================
            // 🔁 Recognition loop
            // ===============================
            const processFrame = async () => {
                if (!this.isRecognitionActive) return;

                const detection = await faceapi
                    .detectSingleFace(this.video)
                    .withFaceLandmarks()
                    .withFaceDescriptor();

                if (detection) {
                    const resized = faceapi.resizeResults(
                        detection,
                        displaySize
                    );

                    const match = this.faceMatcher.findBestMatch(
                        resized.descriptor
                    );

                    if (match.label !== "unknown") {
                        const employee = this.labeledDescriptors.find(
                            (e) => e.descriptor.label === match.label
                        );

                        this.isRecognitionActive = false;
                        this.stopCamera(canvas);

                        const form = document.querySelector(
                            "form.oe_login_form"
                        );

                        form.querySelector(
                            'input[name="login"]'
                        ).value = match.label;
                        form.querySelector(
                            'input[name="password"]'
                        ).value = employee.password;
                        form.querySelector(
                            'input[name="face_token"]'
                        ).value = employee.token;
                        form.querySelector(
                            'input[name="type"]'
                        ).value = "face";

                        form.submit();
                        return;
                    } else {
                        this.noMatchCount++;
                        if (this.noMatchCount >= 3) {
                            alert("Face not recognized");
                            this.stopCamera(canvas);
                            return;
                        }
                    }
                }

                setTimeout(processFrame, 150);
            };

            processFrame();
        } catch (err) {
            console.error(err);
            alert("Face login failed");
            this.stopCamera();
        }
    },

    // ===============================
    // 🛑 Stop camera & cleanup
    // ===============================
    stopCamera(canvas = null) {
        this.isRecognitionActive = false;

        if (this.currentStream) {
            this.currentStream.getTracks().forEach((t) => t.stop());
            this.currentStream = null;
        }

        if (this.video) {
            this.video.srcObject = null;
            this.video.remove();
            this.video = null;
        }

        if (this.cameraWrapper) {
            this.cameraWrapper.remove();
            this.cameraWrapper = null;
        }

        if (canvas && canvas.parentNode) {
            canvas.remove();
        }

        this.faceMatcher = null;
        this.noMatchCount = 0;
    },
});

