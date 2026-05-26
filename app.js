import { initializeApp } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-app.js";
import { getFirestore, collection, addDoc, getDocs, query, orderBy, doc, updateDoc, arrayUnion } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-firestore.js";
import { getStorage, ref, uploadBytes, getDownloadURL } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-storage.js";
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/9.22.1/firebase-auth.js";

// Firebase Configurations
const firebaseConfig = {
  apiKey: "AIzaSyBQ7V6w17s3EUR8n6KR-EZgMmRBQxAFhpM",
  authDomain: "hudkoreels-22c3d.firebaseapp.com",
  projectId: "hudkoreels-22c3d",
  storageBucket: "hudkoreels-22c3d.firebasestorage.app",
  messagingSenderId: "942258546722",
  appId: "1:942258546722:web:c43a44f67164de3be8827b"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const storage = getStorage(app);
const auth = getAuth(app);

// Global Variables State Engine
let globalReelsFeed = []; 
let currentFeedIndex = 0;
let currentUser = null;

let currentLUT = 'f-none';
let currentMotion = 'fx-none';
let currentFrame = 'none';
let currentSpeed = 1.0; 

let overlaySettings = { vignette: false, grain: false, letterbox: false, neon: false, leak: false, grid: false, cyber: false };
let gradingSettings = { brightness: 100, contrast: 100, saturate: 100, hueRotate: 0, blur: 0, sepia: 0, invert: 0 };

let activeLocalVideoFile = null;
let lastRenderedBlob = null; 
let selectedAudioUrl = "";
let selectedAudioName = "Original Sound";
let audioSearchQuery = ""; 
let searchTimeout = null;

let cameraStream = null;
let mediaRecorder = null;
let recordedChunks = [];
let currentFacingMode = "user";
let canvasAnimationId = null;

let globalAudioCtx = null;
let globalAudioSourceNode = null;

// DOM Selectors
const bgmAudioPlayer = document.getElementById("bgmAudio");
const activeVid = document.getElementById("v");
const progressBar = document.getElementById("progressBar");
const cameraVideo = document.getElementById("cameraPreview");
const cameraCanvas = document.getElementById("cameraCanvas");
const canvasCtx = cameraCanvas.getContext("2d");

// Constants Datasets
const KANNADA_PLAYLISTS = [
    { name: "KGF 2", term: "KGF Chapter 2", img: "https://api.dicebear.com/7.x/initials/svg?seed=KGF" },
    { name: "Kantara", term: "Kantara", img: "https://api.dicebear.com/7.x/initials/svg?seed=KN" },
    { name: "Pushpa 2", term: "Pushpa 2 Kannada", img: "https://api.dicebear.com/7.x/initials/svg?seed=PP" }
];

const LUT_PRESETS = {
    'f-none': '', 
    'f-kgf-gold': 'sepia(0.5) contrast(170%) brightness(80%) hue-rotate(-10deg)', 
    'f-kantara': 'saturate(2) contrast(130%) brightness(85%)', 
    'f-oppenheimer': 'contrast(150%) brightness(70%) grayscale(0.4)', 
    'f-cyberpunk': 'hue-rotate(130deg) saturate(2.3) contrast(120%)', 
    'f-vintage': 'sepia(0.8) contrast(90%) brightness(95%)',
    'f-noir': 'grayscale(1) contrast(180%) brightness(80%)', 
    'f-blockbuster': 'contrast(130%) saturate(1.4) hue-rotate(-5deg)',
    'f-coolblue': 'hue-rotate(180deg) saturate(1.2) contrast(110%)',
    'f-sunset': 'sepia(0.3) saturate(1.7) hue-rotate(15deg)',
    'f-matrix': 'hue-rotate(85deg) saturate(1.4) brightness(90%)',
    'f-dreamy': 'blur(0.4px) saturate(1.2) brightness(105%)',
    'f-highkey': 'brightness(135%) contrast(90%)',
    'f-lowkey': 'brightness(65%) contrast(155%)',
    'f-polaroid': 'contrast(112%) saturate(0.85) sepia(0.15)'
};

const MOTION_PRESETS = [
    { id: 'fx-none', name: 'RAW ✖️' }, { id: 'fx-zoom-1', name: 'SLOW ZOOM 🔎' }, { id: 'fx-zoom-2', name: 'MID ZOOM 🔍' },
    { id: 'fx-zoom-3', name: 'MEGA ZOOM 🚀' }, { id: 'fx-shake-h', name: 'HARD SHAKE 🌋' }, { id: 'fx-shake-v', name: 'VERT SHAKE 🌪️' },
    { id: 'fx-bounce', name: 'BASS BOUNCE 🔊' }, { id: 'fx-glitch', name: 'DIGI GLITCH 👾' }, { id: 'fx-pulse', name: 'SLOW PULSE 💓' }
];

const MASTER_FRAMES_DATABASE = {
    'none': { name: 'NO FRAME ✖️', border: 'none', shadow: 'none', padding: '0px' },
    'f-cinema-1': { name: 'CINEMA UltraWide', border: '25px solid #000', padding: '25px' },
    'f-cinema-2': { name: 'VINTAGE Border', border: '15px solid #fff', padding: '15px' },
    'f-cinema-3': { name: 'GOLDEN Frame', border: '12px double #ffaa00', padding: '12px' }
};

// Functions Logic Implementation
function initGlobalAudioContext() {
    if (!globalAudioCtx) {
        globalAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (!globalAudioSourceNode) {
        globalAudioSourceNode = globalAudioCtx.createMediaElementSource(bgmAudioPlayer);
        globalAudioSourceNode.connect(globalAudioCtx.destination);
    }
    if (globalAudioCtx.state === 'suspended') {
        globalAudioCtx.resume();
    }
    return { ctx: globalAudioCtx, source: globalAudioSourceNode };
}

// INSTAGRAM SWIPE ENGINE WITHOUT BLACK SCREEN GAP
const videoPlaybackObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
        const videoEl = entry.target;
        if (entry.isIntersecting) {
            // ತಕ್ಷಣ ಪ್ಲೇ ಮಾಡುವ ಎಂಜಿನ್
            videoEl.play().catch(() => {
                videoEl.muted = true; 
                videoEl.play();
            });
            if (selectedAudioUrl && videoEl.id === 'v') {
                bgmAudioPlayer.play().catch(()=>{});
            }

            // [INSTAGRAM TRICK]: ಮುಂದಿನ ವಿಡಿಯೋವನ್ನು ಬ್ಯಾಕ್‌ಗ್ರೌಂಡ್‌ನಲ್ಲಿ ಮುಂಚಿತವಾಗಿ ಬಫರ್ ಮಾಡಿ ಇಡುವುದು
            const nextReelCard = videoEl.closest('.reel-card')?.nextElementSibling;
            if (nextReelCard) {
                const nextVideo = nextReelCard.querySelector('video');
                if (nextVideo && nextVideo.readyState < 2) {
                    nextVideo.preload = "auto";
                    nextVideo.load(); // ಬ್ಯಾಕ್‌ಗ್ರೌಂಡ್ ಲೋಡಿಂಗ್ ಶುರು
                }
            }
        } else {
            videoEl.pause();
            if (videoEl.id === 'v') bgmAudioPlayer.pause();
        }
    });
}, { threshold: 0.5 }); // 50% ಸ್ಕ್ರೀನ್ ಮೇಲೆ ಕಾಣಿಸಿದ ತಕ್ಷಣ ಲೋಡ್ ಟ್ರಿಗರ್

// ಅಪ್ಲಿಕೇಶನ್‌ನಲ್ಲಿರುವ ಎಲ್ಲಾ ವಿಡಿಯೋ ಟ್ಯಾಗ್‌ಗಳಿಗೆ ಅಟ್ರಿಬ್ಯೂಟ್ ಇಂಜೆಕ್ಟ್ ಮಾಡುವುದು
function initAllVideoAttributes() {
    document.querySelectorAll('video').forEach(vid => {
        vid.setAttribute('preload', 'auto');
        vid.setAttribute('playsinline', 'true');
        vid.setAttribute('webkit-playsinline', 'true');
        videoPlaybackObserver.observe(vid);
    });
}

function renderLiveCameraCanvas() {
    if (cameraVideo.paused || cameraVideo.ended) return;

    let baseLutString = LUT_PRESETS[currentLUT] || '';
    let gradingString = `brightness(${gradingSettings.brightness}%) contrast(${gradingSettings.contrast}%) saturate(${gradingSettings.saturate}%) hue-rotate(${gradingSettings.hueRotate}deg) sepia(${gradingSettings.sepia}%) blur(${gradingSettings.blur}px) invert(${gradingSettings.invert}%)`;
    canvasCtx.filter = `${baseLutString} ${gradingString}`.trim();

    canvasCtx.clearRect(0, 0, cameraCanvas.width, cameraCanvas.height);
    
    if (currentFacingMode === "user") {
        canvasCtx.save();
        canvasCtx.translate(cameraCanvas.width, 0);
        canvasCtx.scale(-1, 1);
        canvasCtx.drawImage(cameraVideo, 0, 0, cameraCanvas.width, cameraCanvas.height);
        canvasCtx.restore();
    } else {
        canvasCtx.drawImage(cameraVideo, 0, 0, cameraCanvas.width, cameraCanvas.height);
    }

    let subtitleText = document.getElementById("caption-box").innerText;
    if (subtitleText && subtitleText !== "ಮಾಸ್ಟರ್ ಎಡಿಟ್ ಶುರುಮಾಡಿ... 🎶" && subtitleText !== "...") {
        canvasCtx.save();
        canvasCtx.filter = "none"; 
        canvasCtx.fillStyle = "rgba(0, 0, 0, 0.6)";
        canvasCtx.fillRect(30, cameraCanvas.height - 140, cameraCanvas.width - 60, 65); 
        canvasCtx.fillStyle = "#ffffff";
        canvasCtx.font = "bold 28px sans-serif";
        canvasCtx.textAlign = "center";
        canvasCtx.fillText(subtitleText, cameraCanvas.width / 2, cameraCanvas.height - 98);
        canvasCtx.restore();
    }

    canvasAnimationId = requestAnimationFrame(renderLiveCameraCanvas);
}

// ULTRA HD 60FPS CAMERA CONFIGURATION
window.openLiveCamera = async () => {
    document.getElementById("cameraRecorderContainer").style.display = "flex";
    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { 
                facingMode: currentFacingMode, 
                width: { ideal: 1080 }, // Instagram Reels Format
                height: { ideal: 1920 }, 
                frameRate: { ideal: 30, max: 60 } // Smooth 60 FPS Capture
            }, 
            audio: { echoCancellation: true, noiseSuppression: true } 
        });
        cameraVideo.srcObject = cameraStream;
        cameraVideo.onloadedmetadata = () => {
            cameraVideo.play();
            cameraCanvas.width = cameraVideo.videoWidth || 1080;
            cameraCanvas.height = cameraVideo.videoHeight || 1920;
            renderLiveCameraCanvas();
        };
    } catch (err) { alert("ಕ್ಯಾಮೆರಾ ಪರ್ಮಿಷನ್ ನೀಡಿ: " + err.message); }
};

window.closeLiveCamera = () => {
    if(canvasAnimationId) cancelAnimationFrame(canvasAnimationId);
    if(cameraStream) cameraStream.getTracks().forEach(track => track.stop());
    cameraVideo.pause();
    document.getElementById("cameraRecorderContainer").style.display = "none";
    bgmAudioPlayer.pause();
};

window.flipLiveCamera = () => {
    currentFacingMode = currentFacingMode === "user" ? "environment" : "user";
    if(canvasAnimationId) cancelAnimationFrame(canvasAnimationId);
    if(cameraStream) cameraStream.getTracks().forEach(track => track.stop());
    openLiveCamera();
};

// HIGH BITRATE SMOOTH RECORDER ENGINE
window.toggleLiveRecording = () => {
    const recBtn = document.getElementById("recBtn");
    if (mediaRecorder && mediaRecorder.state === "recording") {
        mediaRecorder.stop();
        recBtn.classList.remove("recording");
        bgmAudioPlayer.pause();
    } else {
        recordedChunks = [];
        let canvasStream = cameraCanvas.captureStream(30); 
        let mixedStream = new MediaStream();
        canvasStream.getVideoTracks().forEach(track => mixedStream.addTrack(track));

        if (selectedAudioUrl) {
            initGlobalAudioContext();
            bgmAudioPlayer.currentTime = 0;
            bgmAudioPlayer.muted = false; 
            bgmAudioPlayer.play().catch(e => console.log(e));
            const audioTrackStream = bgmAudioPlayer.captureStream ? bgmAudioPlayer.captureStream() : bgmAudioPlayer.mozCaptureStream ? bgmAudioPlayer.mozCaptureStream() : null;
            if (audioTrackStream && audioTrackStream.getAudioTracks().length > 0) {
                mixedStream.addTrack(audioTrackStream.getAudioTracks()[0]);
            }
        } else {
            if (cameraStream && cameraStream.getAudioTracks().length > 0) {
                mixedStream.addTrack(cameraStream.getAudioTracks()[0]);
            }
        }

        // ಕೋಡೆಕ್ ಆಪ್ಟಿಮೈಸೇಶನ್ (Stuck ಆಗುವುದನ್ನು ತಡೆಯಲು)
        let options = { mimeType: 'video/webm;codecs=vp9,opus' };
        if (!MediaRecorder.isTypeSupported(options.mimeType)) {
            options = { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2' };
        }
        if (!MediaRecorder.isTypeSupported(options.mimeType)) {
            options = { mimeType: 'video/webm;codecs=vp8,opus' };
        }

        options.videoBitsPerSecond = 5000000; // 5Mbps HD ಕ್ವಾಲಿಟಿ ಎಕ್ಸ್‌ಪೋರ್ಟ್

        mediaRecorder = new MediaRecorder(mixedStream, options);
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunks.push(e.data); };
        mediaRecorder.onstop = () => {
            if (activeVid.src && activeVid.src.startsWith('blob:')) {
                URL.revokeObjectURL(activeVid.src); // ಮೆಮೊರಿ ಲೀಕ್ ಪ್ರಿವೆನ್ಷನ್
            }

            let blob = new Blob(recordedChunks, { type: options.mimeType });
            activeLocalVideoFile = blob;
            lastRenderedBlob = blob;
            activeVid.src = URL.createObjectURL(blob);
            activeVid.muted = false; 
            activeVid.load(); activeVid.play(); closeLiveCamera();
            document.getElementById("caption-box").innerText = "ಕ್ಯಾಮರಾದಲ್ಲಿ ರೆಕಾರ್ಡ್ ಮಾಡಲಾಗಿದೆ! 📸🎵";
        };
        mediaRecorder.start();
        recBtn.classList.add("recording");
        if(selectedAudioUrl) { bgmAudioPlayer.muted = false; bgmAudioPlayer.play().catch(()=>{}); }
    }
};

window.triggerLocalGallerySave = async () => {
    if (!activeVid.src) return alert("ಉಳಿಸಲು ಯಾವುದೇ ವಿಡಿಯೋ ಇಲ್ಲ!");
    alert("⏳ ಪ್ರೊಸೆಸಿಂಗ್ ಮತ್ತು ಆಡಿಯೋ ಸಿಂಕ್ ಆಗುತ್ತಿದೆ... ದಯವಿಟ್ಟು 5 ಸೆಕೆಂಡ್ ಕಾಯಿರಿ!");

    try {
        const exportCanvas = document.createElement("canvas");
        const exportCtx = exportCanvas.getContext("2d");
        exportCanvas.width = activeVid.videoWidth || 1080;
        exportCanvas.height = activeVid.videoHeight || 1920;

        const canvasStream = exportCanvas.captureStream(30);
        const finalStream = new MediaStream();
        finalStream.addTrack(canvasStream.getVideoTracks()[0]);

        if (selectedAudioUrl) {
            initGlobalAudioContext();
            bgmAudioPlayer.muted = false; 
            bgmAudioPlayer.currentTime = 0;
            await bgmAudioPlayer.play().catch(e => console.log(e)); 
            
            const audioTrackStream = bgmAudioPlayer.captureStream ? bgmAudioPlayer.captureStream() : bgmAudioPlayer.mozCaptureStream ? bgmAudioPlayer.mozCaptureStream() : null;
            if (audioTrackStream && audioTrackStream.getAudioTracks().length > 0) {
                finalStream.addTrack(audioTrackStream.getAudioTracks()[0]);
            }
        } else {
            const nativeAudioStream = activeVid.captureStream ? activeVid.captureStream() : activeVid.mozCaptureStream ? activeVid.mozCaptureStream() : null;
            if (nativeAudioStream && nativeAudioStream.getAudioTracks().length > 0) {
                finalStream.addTrack(nativeAudioStream.getAudioTracks()[0]);
            }
        }

        let ext = '.mp4';
        let options = { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2' };
        
        if (!MediaRecorder.isTypeSupported(options.mimeType)) {
            options = { mimeType: 'video/webm;codecs=vp9,opus' }; ext = '.webm';
        }
        if (!MediaRecorder.isTypeSupported(options.mimeType)) {
            options = { mimeType: 'video/webm' }; ext = '.webm';
        }

        options.videoBitsPerSecond = 5000000;

        const recorder = new MediaRecorder(finalStream, options);
        const chunks = [];
        recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
        
        recorder.onstop = () => {
            const finalBlob = new Blob(chunks, { type: options.mimeType });
            lastRenderedBlob = finalBlob; 
            
            const finalUrl = URL.createObjectURL(finalBlob);
            const a = document.createElement("a");
            a.href = finalUrl;
            a.download = `Hudko_Studio_${Date.now()}${ext}`;
            document.body.appendChild(a); a.click(); document.body.removeChild(a);
            
            activeVid.pause(); bgmAudioPlayer.pause();
            activeVid.currentTime = 0; activeVid.play();
            if (selectedAudioUrl) bgmAudioPlayer.play().catch(()=>{});
        };

        activeVid.currentTime = 0;
        activeVid.play();
        recorder.start();

        function drawFrame() {
            if (activeVid.paused || activeVid.ended || recorder.state !== "recording") {
                if(recorder.state === "recording") recorder.stop();
                return;
            }
            
            let baseLutString = LUT_PRESETS[currentLUT] || '';
            let gradingString = `brightness(${gradingSettings.brightness}%) contrast(${gradingSettings.contrast}%) saturate(${gradingSettings.saturate}%) hue-rotate(${gradingSettings.hueRotate}deg) sepia(${gradingSettings.sepia}%) blur(${gradingSettings.blur}px) invert(${gradingSettings.invert}%)`;
            exportCtx.filter = `${baseLutString} ${gradingString}`.trim();
            exportCtx.drawImage(activeVid, 0, 0, exportCanvas.width, exportCanvas.height);
            exportCtx.filter = "none"; 

            if (overlaySettings.vignette) {
                let grd = exportCtx.createRadialGradient(exportCanvas.width/2, exportCanvas.height/2, exportCanvas.width*0.3, exportCanvas.width/2, exportCanvas.height/2, exportCanvas.width*0.9);
                grd.addColorStop(0, "transparent"); grd.addColorStop(1, "rgba(0,0,0,0.85)");
                exportCtx.fillStyle = grd; exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
            }
            if (overlaySettings.letterbox) {
                exportCtx.fillStyle = "black";
                exportCtx.fillRect(0, 0, exportCanvas.width, exportCanvas.height * 0.08);
                exportCtx.fillRect(0, exportCanvas.height * 0.92, exportCanvas.width, exportCanvas.height * 0.08);
            }
            if (overlaySettings.neon) {
                exportCtx.strokeStyle = "#00fff2"; exportCtx.lineWidth = 14; exportCtx.strokeRect(0, 0, exportCanvas.width, exportCanvas.height);
            }

            if (currentFrame === 'f-cinema-1') {
                exportCtx.strokeStyle = "black"; exportCtx.lineWidth = 50; exportCtx.strokeRect(0, 0, exportCanvas.width, exportCanvas.height);
            } else if (currentFrame === 'f-cinema-2') {
                exportCtx.strokeStyle = "white"; exportCtx.lineWidth = 30; exportCtx.strokeRect(0, 0, exportCanvas.width, exportCanvas.height);
            } else if (currentFrame === 'f-cinema-3') {
                exportCtx.strokeStyle = "#ffaa00"; exportCtx.lineWidth = 24; exportCtx.strokeRect(0, 0, exportCanvas.width, exportCanvas.height);
            }

            let subtitleText = document.getElementById("caption-box").innerText;
            if (subtitleText && subtitleText !== "ಮಾಸ್ಟರ್ ಎಡಿಟ್ ಶುರುಮಾಡಿ... 🎶") {
                exportCtx.fillStyle = "rgba(0, 0, 0, 0.6)";
                exportCtx.fillRect(20, exportCanvas.height - 120, exportCanvas.width - 40, 60);
                exportCtx.fillStyle = "#ffffff";
                exportCtx.font = "bold 24px sans-serif";
                exportCtx.textAlign = "center";
                exportCtx.fillText(subtitleText, exportCanvas.width / 2, exportCanvas.height - 80);
            }

            requestAnimationFrame(drawFrame);
        }
        drawFrame();
        
        let vidDuration = activeVid.duration && isFinite(activeVid.duration) && activeVid.duration > 0 ? activeVid.duration : 10;
        setTimeout(() => {
            if(recorder.state === "recording") recorder.stop();
        }, vidDuration * 1000);

    } catch (err) { alert("ಸೇವ್ ಮಾಡಲು ಸಾಧ್ಯವಾಗುತ್ತಿಲ್ಲ: " + err.message); }
};

window.triggerDirectFileShare = async () => {
    if (!activeVid.src) return alert("ಶೇರ್ ಮಾಡಲು ಯಾವುದೇ ವಿಡಿಯೋ ಇಲ್ಲ!");

    try {
        let blobToShare = lastRenderedBlob || activeLocalVideoFile;
        if (!blobToShare) {
            if (globalReelsFeed[currentFeedIndex]) {
               if (navigator.share) {
                   await navigator.share({
                      title: 'Hudko Studio',
                      text: document.getElementById("caption-box").innerText,
                      url: globalReelsFeed[currentFeedIndex].url
                   });
                   return;
               } else {
                   navigator.clipboard.writeText(globalReelsFeed[currentFeedIndex].url);
                   alert("ಲಿಂಕ್ ಕಾಪಿ ಮಾಡಲಾಗಿದೆ!");
                   return;
               }
            }
            alert("ದಯವಿಟ್ಟು ಮೊದಲು 💾 Save ಬಟನ್ ಕ್ಲಿಕ್ ಮಾಡಿ ಗ್ಯಾಲರಿ ಫೈಲ್ ರೆಡಿ ಮಾಡಿ!");
            return;
        }

        let ext = blobToShare.type.includes('webm') ? '.webm' : '.mp4';
        const fileToShare = new File([blobToShare], `Hudko_Reel_${Date.now()}${ext}`, { type: blobToShare.type });
        
        if (navigator.canShare && navigator.canShare({ files: [fileToShare] })) {
            await navigator.share({
                files: [fileToShare],
                title: 'Hudko Reels Max',
                text: document.getElementById("caption-box").innerText
            });
        } else {
            alert("ಡೈರೆಕ್ಟ್ ವಾಟ್ಸಾಪ್ ಶೇರ್ ಸಪೋರ್ಟ್ ಆಗ್ತಿಲ್ಲ, ಮೊದಲು ವಿಡಿಯೋವನ್ನು 💾 Save ಮಾಡಿ ನಂತರ ಗ್ಯಾಲರಿಯಿಂದ ಕಳುಹಿಸಿ.");
        }
    } catch (err) { console.log("ಶೇರಿಂಗ್ ಫೇಲ್ ಆಗಿದೆ: ", err); }
};

window.loginWithEmail = async () => {
    let email = document.getElementById("emailInput").value.trim(); 
    let pass = document.getElementById("passInput").value.trim();
    if(!email || !pass) return alert("ದಯವಿಟ್ಟು ಇಮೇಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ!");
    try { await signInWithEmailAndPassword(auth, email, pass); } catch (err) { alert(err.message); }
};
window.signUpWithEmail = async () => {
    let email = document.getElementById("emailInput").value.trim(); 
    let pass = document.getElementById("passInput").value.trim();
    if(!email || !pass) return alert("ದಯವಿಟ್ಟು ಇಮೇಲ್ ಮತ್ತು ಪಾಸ್‌ವರ್ಡ್ ನಮೂದಿಸಿ!");
    try { await createUserWithEmailAndPassword(auth, email, pass); alert("ಅಕೌಂಟ್ ರೆಡಿಯಾಗಿದೆ!"); } catch (err) { alert(err.message); }
};
window.logoutApp = () => signOut(auth);

onAuthStateChanged(auth, (user) => {
    if (user) { 
        currentUser = user; 
        document.getElementById("authScreen").style.display = "none"; 
        document.getElementById("appContent").style.display = "block"; 
        loadGlobalReelsFeed(); 
    } else { 
        currentUser = null; 
        document.getElementById("authScreen").style.display = "flex"; 
        document.getElementById("appContent").style.display = "none"; 
        document.getElementById("emailInput").value = "";
        document.getElementById("passInput").value = "";
    }
});

async function loadGlobalReelsFeed() {
    try {
        const q = query(collection(db, "reels"), orderBy("timestamp", "desc"));
        const querySnapshot = await getDocs(q); globalReelsFeed = []; 
        querySnapshot.forEach((doc) => { let data = doc.data(); data.id = doc.id; globalReelsFeed.push(data); });
        if(globalReelsFeed.length > 0) {
            renderReelFromFeed(globalReelsFeed[currentFeedIndex]);
            setTimeout(initAllVideoAttributes, 500); // ಫೀಡ್ ಲೋಡ್ ಆದ ತಕ್ಷಣ ವಿಡಿಯೋ ಆಟ್ರಿಬ್ಯೂಟ್ ಇಂಜೆಕ್ಟ್ ಮಾಡುವುದು
        }
    } catch (err) { console.error(err); }
}

function renderReelFromFeed(reelData) {
    if(!reelData) return; 
    activeVid.src = reelData.url;
    activeLocalVideoFile = null; 
    lastRenderedBlob = null; 

    document.getElementById("uploader-tag").innerText = reelData.uploader ? `@${reelData.uploader}` : "@anonymous";
    document.getElementById("caption-box").innerText = reelData.subtitle || "...";
    document.getElementById("audio-tag").innerHTML = `<i class="material-icons" style="font-size:14px">music_note</i> ` + (reelData.audioTrackName || "Original Sound");

    if(reelData.audioTrackUrl) { 
        selectedAudioUrl = reelData.audioTrackUrl;
        selectedAudioName = reelData.audioTrackName || "Original Sound";
        bgmAudioPlayer.src = reelData.audioTrackUrl; bgmAudioPlayer.currentTime = 0; bgmAudioPlayer.muted = false;
        bgmAudioPlayer.play().catch(() => { bgmAudioPlayer.muted = true; bgmAudioPlayer.play(); }); activeVid.muted = true; 
    } else { 
        selectedAudioUrl = "";
        bgmAudioPlayer.pause(); activeVid.muted = false; 
    }
    
    activeVid.className = reelData.motionClass || "fx-none";
    activeVid.playbackRate = reelData.speed || 1.0;
    currentFrame = reelData.framePresetId || 'none';
    currentLUT = reelData.lutPreset || 'f-none';

    gradingSettings.brightness = reelData.bright || 100;
    gradingSettings.contrast = reelData.cont || 100;
    gradingSettings.saturate = reelData.sat || 100;
    gradingSettings.hueRotate = reelData.hue || 0;
    gradingSettings.blur = reelData.blur || 0;
    gradingSettings.sepia = reelData.sepia || 0;
    gradingSettings.invert = reelData.invert || 0;
    overlaySettings = reelData.overlaysMap || { vignette: false, grain: false, letterbox: false, neon: false, leak: false, grid: false, cyber: false };

    applyMasterCinematicEngine();
}

// Gestures Swipe Engine
let lastTapTime = 0; let touchstartY = 0, touchendY = 0;
document.getElementById('reelsContainer').addEventListener('touchstart', e => { touchstartY = e.changedTouches[0].screenY; });
document.getElementById('reelsContainer').addEventListener('touchend', e => {
    touchendY = e.changedTouches[0].screenY; let currentTime = new Date().getTime(); let tapLength = currentTime - lastTapTime;
    if (Math.abs(touchendY - touchstartY) > 40) {
        if (globalReelsFeed.length === 0) return;
        if (touchendY < touchstartY) { currentFeedIndex = (currentFeedIndex + 1) % globalReelsFeed.length; renderReelFromFeed(globalReelsFeed[currentFeedIndex]); }
        else { currentFeedIndex = (currentFeedIndex - 1 + globalReelsFeed.length) % globalReelsFeed.length; renderReelFromFeed(globalReelsFeed[currentFeedIndex]); }
        lastTapTime = 0; return;
    }
    if (tapLength < 300 && tapLength > 0) { triggerSocialAction('like'); e.preventDefault(); } 
    else { setTimeout(() => { if (currentTime - lastTapTime >= 300 && Math.abs(touchendY - touchstartY) < 10) togglePlayPause(); }, 300); }
    lastTapTime = currentTime;
});

function togglePlayPause() {
    let indicator = document.getElementById("playIndicator");
    if(activeVid.paused) { activeVid.play(); bgmAudioPlayer.play().catch(()=>{}); indicator.innerText = "▶️"; } 
    else { activeVid.pause(); bgmAudioPlayer.pause(); indicator.innerText = "⏸️"; }
    indicator.style.opacity = "1"; setTimeout(() => { indicator.style.opacity = "0"; }, 600);
}

activeVid.addEventListener('timeupdate', () => {
    if(!activeVid.duration) return; progressBar.style.width = ((activeVid.currentTime / activeVid.duration) * 100) + "%";
});

window.triggerSocialAction = async (action) => {
    if(globalReelsFeed.length === 0) return;
    let currentReel = globalReelsFeed[currentFeedIndex]; 
    const reelRef = doc(db, "reels", currentReel.id);
    if (action === 'like') {
        await updateDoc(reelRef, { likes: arrayUnion(currentUser ? currentUser.email : "guest") });
        document.getElementById("count-like").innerText = parseInt(document.getElementById("count-like").innerText) + 1;
    } else if (action === 'comment') {
        let commentText = prompt("ನಿಮ್ಮ ಕಾಮೆಂಟ್:"); if(!commentText) return;
        await updateDoc(reelRef, { comments: arrayUnion({ user: currentUser ? currentUser.email : "Guest", text: commentText }) });
        document.getElementById("count-comment").innerText = parseInt(document.getElementById("count-comment").innerText) + 1;
    }
};

document.getElementById("fileInput").addEventListener("change", function() {
    let file = this.files[0]; if(!file) return; 
    activeLocalVideoFile = file;
    lastRenderedBlob = null;
    bgmAudioPlayer.pause(); activeVid.src = URL.createObjectURL(file); activeVid.muted = false; activeVid.play();
});

window.exportCinematicVideo = async () => {
    let fileToUpload = lastRenderedBlob || activeLocalVideoFile;
    if(!fileToUpload) return alert("ಮೊದಲು ಗ್ಯಾಲರಿಯಿಂದ ವಿಡಿಯೋ ಸೆಲೆಕ್ಟ್ ಮಾಡಿ ಅಥವಾ ಲೈವ್ ಕ್ಯಾಮ್ ಬಳಸಿ ರೆಕಾರ್ಡ್ ಮಾಡಿ!");
    let expBtn = document.querySelector(".export-btn"); 
    let originalText = expBtn.innerText;
    expBtn.innerText = "⏳ Uploading...";
    expBtn.disabled = true;

    try {
        const formData = new FormData();
        formData.append("file", fileToUpload);
        formData.append("upload_preset", "jncyejw0"); 

        let cloudinaryResponse = await fetch("https://api.cloudinary.com/v1_1/dtcrafztp/video/upload", {
            method: "POST",
            body: formData,
            credentials: "omit" 
        });

        let cloudinaryData = await cloudinaryResponse.json();
        if (cloudinaryData.error) throw new Error(cloudinaryData.error.message);

        let downloadUrl = cloudinaryData.secure_url; 
        if(!downloadUrl) throw new Error("Cloudinary ಅಪ್ಲೋಡ್ ಲಿಂಕ್ ಸಿಗುತ್ತಿಲ್ಲ!");

        await addDoc(collection(db, "reels"), {
            url: downloadUrl, 
            uploader: currentUser ? currentUser.email.split('@')[0] : "user",
            subtitle: document.getElementById("caption-box").innerText, 
            audioTrackUrl: selectedAudioUrl, 
            audioTrackName: selectedAudioName,
            lutPreset: currentLUT, 
            motionClass: currentMotion, 
            framePresetId: currentFrame, 
            speed: currentSpeed, 
            overlaysMap: overlaySettings,
            bright: gradingSettings.brightness, 
            cont: gradingSettings.contrast, 
            sat: gradingSettings.saturate, 
            hue: gradingSettings.hueRotate, 
            blur: gradingSettings.blur, 
            sepia: gradingSettings.sepia, 
            invert: gradingSettings.invert,
            likes: [], 
            comments: [], 
            timestamp: Date.now()
        });

        alert("💥 ரீல் ಯಶಸ್ವಿಯಾಗಿ ಅಪ್ಲೋಡ್ ಮತ್ತು ಪಬ್ಲಿಶ್ ಆಗಿದೆ!"); 
        loadGlobalReelsFeed();
    } catch (err) { 
        alert("ಅಪ್ಲೋಡ್ ದೋಷ: " + err.message); 
    } finally { 
        expBtn.innerText = originalText; 
        expBtn.disabled = false;
    }
};

window.triggerPanelOpen = (tabType, labelHeader) => {
    document.querySelectorAll(".footer-nav-item").forEach(item => item.classList.remove("active-trigger"));
    const panel = document.getElementById("panel");
    const currentActiveFooterBtn = document.getElementById(`btn-nav-${tabType === 'frame' || tabType === 'overlay' || tabType === 'speed' || tabType === 'subtitle' ? 'more' : tabType}`);
    if(currentActiveFooterBtn) currentActiveFooterBtn.classList.add("active-trigger");

    document.getElementById("panelTitleDisplay").innerText = labelHeader;
    panel.classList.add("open");
    renderTools(tabType);
};

window.closeStudioPanel = () => {
    document.getElementById("panel").classList.remove("open");
    document.querySelectorAll(".footer-nav-item").forEach(item => item.classList.remove("active-trigger"));
};

async function searchLiveWorldwideTracks(queryText) {
    let listWrapper = document.getElementById("audioListWrapper"); if(!listWrapper) return;
    try {
        let response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(queryText)}&media=music&limit=30`);
        let data = await response.json(); if(!data.results || data.results.length === 0) return;
        listWrapper.innerHTML = "";
        data.results.forEach(track => {
            let isSelected = selectedAudioUrl === track.previewUrl;
            let item = document.createElement("div"); item.className = `song-list-item ${isSelected ? 'active-song' : ''}`;
            item.innerHTML = `
                <div class="song-left-info"><img class="song-poster" src="${track.artworkUrl60}">
                <div class="song-meta-text"><span class="song-display-title">${track.trackName}</span>
                <span class="song-artist-sub">${track.artistName}</span></div></div>
                <button class="song-play-btn-circle">${isSelected && !bgmAudioPlayer.paused ? '⏸' : '▶'}</button>`;
            item.onclick = function(e) { e.stopPropagation(); playSelectedAudioTrack(track.previewUrl, track.trackName); searchLiveWorldwideTracks(queryText); };
            listWrapper.appendChild(item);
        });
    } catch (err) { console.error(err); }
}

function playSelectedAudioTrack(url, name) {
    initGlobalAudioContext();
    if (selectedAudioUrl === url && !bgmAudioPlayer.paused) { bgmAudioPlayer.pause(); } 
    else {
        selectedAudioUrl = url; selectedAudioName = name; bgmAudioPlayer.src = url; bgmAudioPlayer.load();
        bgmAudioPlayer.play().then(() => { if(activeVid) activeVid.muted = true; }).catch(() => { bgmAudioPlayer.muted = true; bgmAudioPlayer.play(); });
        document.getElementById("audio-tag").innerHTML = `<i class="material-icons" style="font-size:14px">music_note</i> ` + name;
    }
}

function renderTools(type) {
    let content = document.getElementById("content"); content.innerHTML = ""; content.className = "grid-content";
    
    if (type === "lut") {
        Object.keys(LUT_PRESETS).forEach(key => {
            let b = document.createElement("button"); b.className = `item-btn ${currentLUT === key ? 'selected' : ''}`;
            b.innerText = key.replace('f-', '').toUpperCase();
            b.onclick = () => { currentLUT = key; applyMasterCinematicEngine(); renderTools('lut'); };
            content.appendChild(b);
        });
    } 
    else if (type === "motion") {
        MOTION_PRESETS.forEach(m => {
            let b = document.createElement("button"); b.className = `item-btn ${currentMotion === m.id ? 'selected' : ''}`;
            b.innerText = m.name;
            b.onclick = () => { currentMotion = m.id; applyMasterCinematicEngine(); renderTools('motion'); };
            content.appendChild(b);
        });
    }
    else if (type === "overlay") {
        let divWrap = document.createElement("div"); divWrap.style.gridColumn = "span 3"; divWrap.style.display="flex"; divWrap.style.gap="4px"; divWrap.style.marginBottom="5px";
        divWrap.innerHTML = `
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('overlay', '🎭 Overlays Engine')">Overlays</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('frame', '🖼️ Borders Frame')">Frames</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('speed', '⚡ Speed Logic')">Speed</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('subtitle', '✍️ Add Dialogue Subtitle')">Text</button>
        `;
        content.appendChild(divWrap);

        let overlaysList = [
            { id: 'vignette', name: 'VIGNETTE 🌑' }, { id: 'grain', name: 'CINEMA GRAIN 🌫️' }, { id: 'letterbox', name: 'CINEMA BARS 🎞️' },
            { id: 'neon', name: 'NEON BORDER 💎' }, { id: 'leak', name: 'LIGHT LEAK 🌅' }, { id: 'grid', name: 'CAMERA GRID 🌐' }, { id: 'cyber', name: 'CRT LINES 📺' }
        ];
        overlaysList.forEach(o => {
            let b = document.createElement("button"); b.className = `item-btn ${overlaySettings[o.id] ? 'selected' : ''}`;
            b.innerText = o.name;
            b.onclick = () => { overlaySettings[o.id] = !overlaySettings[o.id]; applyMasterCinematicEngine(); renderTools('overlay'); };
            content.appendChild(b);
        });
    }
    else if (type === "frame") {
        let divWrap = document.createElement("div"); divWrap.style.gridColumn = "span 3"; divWrap.style.display="flex"; divWrap.style.gap="4px"; divWrap.style.marginBottom="5px";
        divWrap.innerHTML = `
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('overlay', '🎭 Overlays Engine')">Overlays</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('frame', '🖼️ Borders Frame')">Frames</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('speed', '⚡ Speed Logic')">Speed</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('subtitle', '✍️ Add Dialogue Subtitle')">Text</button>
        `;
        content.appendChild(divWrap);

        Object.keys(MASTER_FRAMES_DATABASE).forEach(key => {
            let b = document.createElement("button"); b.className = `item-btn ${currentFrame === key ? 'selected' : ''}`;
            b.innerText = MASTER_FRAMES_DATABASE[key].name;
            b.onclick = () => { currentFrame = key; applyMasterCinematicEngine(); renderTools('frame'); };
            content.appendChild(b);
        });
    }
    else if (type === "speed") {
        let divWrap = document.createElement("div"); divWrap.style.gridColumn = "span 3"; divWrap.style.display="flex"; divWrap.style.gap="4px"; divWrap.style.marginBottom="5px";
        divWrap.innerHTML = `
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('overlay', '🎭 Overlays Engine')">Overlays</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('frame', '🖼️ Borders Frame')">Frames</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('speed', '⚡ Speed Logic')">Speed</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('subtitle', '✍️ Add Dialogue Subtitle')">Text</button>
        `;
        content.appendChild(divWrap);

        let speeds = [0.25, 0.5, 1.0, 1.5, 2.0, 3.0];
        speeds.forEach(s => {
            let b = document.createElement("button"); b.className = `item-btn ${currentSpeed === s ? 'selected' : ''}`;
            b.innerText = s === 1.0 ? "NORMAL ⚡" : `${s}x ${s < 1 ? 'SLOW 🐢' : 'FAST 🚀'}`;
            b.onclick = () => { currentSpeed = s; activeVid.playbackRate = s; renderTools('speed'); };
            content.appendChild(b);
        });
    }
    else if (type === "subtitle") {
        content.className = "slider-container";
        let divWrap = document.createElement("div"); divWrap.style.display="flex"; divWrap.style.gap="4px";
        divWrap.innerHTML = `
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('overlay', '🎭 Overlays Engine')">Overlays</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('frame', '🖼️ Borders Frame')">Frames</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('speed', '⚡ Speed Logic')">Speed</button>
          <button class="item-btn" style="flex:1" onclick="triggerPanelOpen('subtitle', '✍️ Add Dialogue Subtitle')">Text</button>
        `;
        content.appendChild(divWrap);

        let input = document.createElement("input"); input.type = "text"; input.className = "caption-input"; input.placeholder = "ಡೈಲಾಗ್ ಸಬ್‌ಟೈಟಲ್ ಇಲ್ಲಿ ಬರೆಯಿರಿ...";
        input.value = document.getElementById("caption-box").innerText === "ಮಾಸ್ಟರ್ ಎಡಿಟ್ ಶುರುಮಾಡಿ... 🎶" ? "" : document.getElementById("caption-box").innerText;
        input.oninput = function() { document.getElementById("caption-box").innerText = this.value || "..."; };
        content.appendChild(input);
    }
    else if (type === "color") {
        content.className = "slider-container";
        let controls = [
            { id: 'brightness', label: 'BRIGHTNESS', min: 30, max: 200, unit: '%' }, { id: 'contrast', label: 'CONTRAST', min: 30, max: 250, unit: '%' },
            { id: 'saturate', label: 'SATURATION', min: 0, max: 300, unit: '%' }, { id: 'hueRotate', label: 'COLOR HUE', min: 0, max: 360, unit: 'deg' },
            { id: 'sepia', label: 'SEPIA', min: 0, max: 100, unit: '%' }, { id: 'blur', label: 'BLUR', min: 0, max: 10, unit: 'px' }, { id: 'invert', label: 'INVERT', min: 0, max: 100, unit: '%' }
        ];
        controls.forEach(c => {
            let div = document.createElement("div"); div.className = "slider-group";
            div.innerHTML = `<label><span>${c.label}</span><span id="v-${c.id}">${gradingSettings[c.id]}${c.unit}</span></label>
                             <input type="range" min="${c.min}" max="${c.max}" value="${gradingSettings[c.id]}">`;
            div.querySelector("input").oninput = function() { gradingSettings[c.id] = this.value; document.getElementById(`v-${c.id}`).innerText = this.value + c.unit; applyMasterCinematicEngine(); };
            content.appendChild(div);
        });
     }
    else if (type === "audio") {
        content.className = "audio-section-wrapper";
        let searchInput = document.createElement("input"); searchInput.type = "text"; searchInput.className = "audio-search-bar";
        searchInput.placeholder = "🔍 ಇಲ್ಲಿ ಟೈಪ್ ಮಾಡಿ (KGF, Kantara...)"; searchInput.value = audioSearchQuery;
        searchInput.oninput = function() {
            audioSearchQuery = this.value.trim(); clearTimeout(searchTimeout);
            if(audioSearchQuery.length > 1) { searchTimeout = setTimeout(() => { searchLiveWorldwideTracks(audioSearchQuery); }, 400); }
        };
        content.appendChild(searchInput);

        let plRow = document.createElement("div"); plRow.className = "playlist-scroll-row";
        KANNADA_PLAYLISTS.forEach(p => {
            let pCard = document.createElement("div"); pCard.className = "playlist-card"; pCard.innerHTML = `<img src="${p.img}"><p>${p.name}</p>`;
            pCard.onclick = () => { searchInput.value = p.name; audioSearchQuery = p.term; searchLiveWorldwideTracks(p.term); };
            plRow.appendChild(pCard);
        });
        content.appendChild(plRow);

        let listWrapper = document.createElement("div"); listWrapper.id = "audioListWrapper"; listWrapper.className = "songs-vertical-list";
        content.appendChild(listWrapper); searchLiveWorldwideTracks("Kannada Hits");
    }
}

function applyMasterCinematicEngine() {
    let baseLutString = LUT_PRESETS[currentLUT] || '';
    let gradingString = `brightness(${gradingSettings.brightness}%) contrast(${gradingSettings.contrast}%) saturate(${gradingSettings.saturate}%) hue-rotate(${gradingSettings.hueRotate}deg) sepia(${gradingSettings.sepia}%) blur(${gradingSettings.blur}px) invert(${gradingSettings.invert}%)`.trim();
    
    if(activeVid) { activeVid.className = currentMotion; activeVid.style.filter = `${baseLutString} ${gradingString}`.trim(); }
    
    let frameData = MASTER_FRAMES_DATABASE[currentFrame] || MASTER_FRAMES_DATABASE['none'];
    let frameOverlay = document.getElementById("frameMasterOverlay");
    let wrapperMain = document.getElementById("videoWrapperMain");
    
    if(frameOverlay && wrapperMain) {
        frameOverlay.style.border = frameData.border || 'none';
        frameOverlay.style.boxShadow = frameData.shadow || 'none';
        wrapperMain.style.padding = frameData.padding || '0px';
    }

    document.getElementById("vignette").style.display = overlaySettings.vignette ? "block" : "none";
    document.getElementById("grain").style.display = overlaySettings.grain ? "block" : "none";
    document.getElementById("letterbox").style.display = overlaySettings.letterbox ? "block" : "none";
    document.getElementById("neonOverlay").style.display = overlaySettings.neon ? "block" : "none";
    document.getElementById("leakOverlay").style.display = overlaySettings.leak ? "block" : "none";
    document.getElementById("gridOverlay").style.display = overlaySettings.grid ? "block" : "none";
    document.getElementById("cyberOverlay").style.display = overlaySettings.cyber ? "block" : "none";
}

// Global Window Bindings Engine
window.triggerPanelOpen = triggerPanelOpen; 
window.closeStudioPanel = closeStudioPanel;
window.logoutApp = logoutApp; 
window.loginWithEmail = loginWithEmail; 
window.signUpWithEmail = signUpWithEmail; 
window.exportCinematicVideo = exportCinematicVideo; 
window.openLiveCamera = openLiveCamera; 
window.closeLiveCamera = closeLiveCamera; 
window.flipLiveCamera = flipLiveCamera; 
window.toggleLiveRecording = toggleLiveRecording;
window.triggerLocalGallerySave = triggerLocalGallerySave; 
window.triggerDirectFileShare = triggerDirectFileShare;

// ಆಪ್ ಪೂರ್ತಿ ಲೋಡ್ ಆದ ತಕ್ಷಣ ರೇಲ್ಸ್ ಇಂಜಿನ್ ಸ್ಟಾರ್ಟ್ ಮಾಡಿ
document.addEventListener('DOMContentLoaded', () => {
    initAllVideoAttributes();
});
