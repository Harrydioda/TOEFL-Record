import { initializeApp } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-app.js";
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-auth.js";
import { doc, getDoc, getFirestore, serverTimestamp, setDoc } from "https://www.gstatic.com/firebasejs/12.17.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAljj02X7Yck_qMZJ77oPixShQz9S0yLuM",
  authDomain: "toefl-harry.firebaseapp.com",
  databaseURL: "https://toefl-harry-default-rtdb.firebaseio.com",
  projectId: "toefl-harry",
  storageBucket: "toefl-harry.firebasestorage.app",
  messagingSenderId: "441764998718",
  appId: "1:441764998718:web:0f6c1b11c5ab989df8eb6f",
  measurementId: "G-1B86K5L677"
};

const firebaseApp = initializeApp(firebaseConfig);
const firebaseAuth = getAuth(firebaseApp);
const firestore = getFirestore(firebaseApp);
const googleProvider = new GoogleAuthProvider();
const appBridge = window.toeflAppBridge;
const cloudStatus = document.getElementById("cloud-status");
const signInButton = document.getElementById("cloud-sign-in");
const signOutButton = document.getElementById("cloud-sign-out");
let activeUser = null;
let authGeneration = 0;

function setCloudStatus(message, state = "") {
  cloudStatus.textContent = message;
  cloudStatus.className = state;
}

function stateDocument(user) {
  return doc(firestore, "users", user.uid, "app", "state");
}

async function writeCloudState(snapshot) {
  if (!activeUser) return;
  setCloudStatus("Saving to Firebase...");
  try {
    await setDoc(stateDocument(activeUser), {
      state: snapshot,
      updatedAt: serverTimestamp()
    });
    setCloudStatus(`Synced · ${activeUser.displayName || activeUser.email || "Google account"}`, "connected");
  } catch (error) {
    console.error("Firebase save failed", error);
    setCloudStatus("Cloud unavailable · saved locally", "error");
    appBridge.notify("Firebase could not save. Your local copy is still safe.");
  }
}

signInButton.addEventListener("click", async () => {
  if (location.protocol === "file:") {
    appBridge.notify("Google sign-in will work after the site is hosted.");
    return;
  }
  signInButton.disabled = true;
  setCloudStatus("Opening Google sign-in...");
  try {
    await signInWithPopup(firebaseAuth, googleProvider);
  } catch (error) {
    console.error("Firebase sign-in failed", error);
    const message = error?.code === "auth/unauthorized-domain"
      ? "Add this website domain to Firebase Authentication."
      : "Google sign-in was not completed.";
    setCloudStatus("Sign-in unavailable · local mode", "error");
    appBridge.notify(message);
  } finally {
    signInButton.disabled = false;
  }
});

signOutButton.addEventListener("click", async () => {
  appBridge.setCloudWriter(null);
  await signOut(firebaseAuth);
  appBridge.notify("Signed out. This browser keeps a local copy.");
});

onAuthStateChanged(firebaseAuth, async (user) => {
  const generation = ++authGeneration;
  appBridge.setCloudWriter(null);
  activeUser = user;
  signInButton.hidden = Boolean(user);
  signOutButton.hidden = !user;
  if (!user) {
    setCloudStatus("Local data only");
    return;
  }

  setCloudStatus("Loading Firebase data...");
  try {
    const snapshot = await getDoc(stateDocument(user));
    if (generation !== authGeneration) return;
    if (snapshot.exists() && snapshot.data()?.state) {
      appBridge.replaceData(snapshot.data().state);
    } else {
      await writeCloudState(appBridge.getData());
    }
    if (generation !== authGeneration) return;
    appBridge.setCloudWriter(writeCloudState);
    setCloudStatus(`Synced · ${user.displayName || user.email || "Google account"}`, "connected");
  } catch (error) {
    console.error("Firebase load failed", error);
    setCloudStatus("Cloud unavailable · saved locally", "error");
    appBridge.notify("Check Google sign-in and Firestore security rules.");
  }
});
