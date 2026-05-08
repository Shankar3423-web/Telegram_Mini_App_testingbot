import dotenv from "dotenv"
import TelegramBot from "node-telegram-bot-api"
import admin from "firebase-admin"
import fs from "fs"

dotenv.config()

console.log("🤖 Telegram Bot starting...")
console.log("BOT_TOKEN loaded:", process.env.BOT_TOKEN ? "YES ✅" : "NO ❌")

/* ============================
   TELEGRAM BOT INIT
============================ */
const bot = new TelegramBot(process.env.BOT_TOKEN, { polling: true })

/* ============================
   FIREBASE ADMIN INIT
============================ */
if (!admin.apps.length) {
    admin.initializeApp({
        credential: admin.credential.cert(
            JSON.parse(fs.readFileSync("./firebase-admin.json", "utf8"))
        ),
        databaseURL: process.env.FIREBASE_DB_URL
    })
}

const db = admin.database()

/* ============================
   /start HANDLER (REFERRAL CORE)
============================ */
bot.onText(/\/start(?: (.+))?/, async (msg, match) => {
    try {
        const tgUserId = msg.from.id
        const payload = match?.[1] || ""

        console.log("Start payload:", payload)

        // payload format: ref_<code>_<referrerId>
        if (!payload.startsWith("ref_")) return

        const parts = payload.split("_")
        if (parts.length < 3) return

        const referrerId = parts[2]

        if (String(referrerId) === String(tgUserId)) return

        const referredRef = db.ref(`users/${tgUserId}`)
        const referrerRef = db.ref(`users/${referrerId}`)
        const referralCheckRef = db.ref(`users/${tgUserId}/referredBy`)

        const alreadyReferred = (await referralCheckRef.get()).exists()
        if (alreadyReferred) {
            console.log("Referral already processed")
            return
        }

        // Save referral link
        await referralCheckRef.set(referrerId)

        // Add referral record
        await referrerRef.child("referrals").push(tgUserId)

        // Update scores
        await referrerRef.child("Score").transaction((s) => ({
            network_score: (s?.network_score || 0) + 100,
            total_score: (s?.total_score || 0) + 100
        }))

        await referredRef.child("Score").transaction((s) => ({
            network_score: (s?.network_score || 0) + 50,
            total_score: (s?.total_score || 0) + 50
        }))

        console.log("✅ Referral success:", referrerId, "→", tgUserId)

    } catch (err) {
        console.error("Referral error:", err)
    }
})
