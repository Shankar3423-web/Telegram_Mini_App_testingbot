import React, { createContext, useContext, useEffect, useState } from "react"
import { useTelegram } from "./TelegramContext"
import { database } from "../services/FirebaseConfig"
import { ref, get, onValue } from "firebase/database"

const ReferralContext = createContext()
export const useReferral = () => useContext(ReferralContext)

export const ReferralProvider = ({ children }) => {
  const { user } = useTelegram()
  const [inviteLink, setInviteLink] = useState("")
  const [invitedFriends, setInvitedFriends] = useState([])

  /* =========================
     GENERATE INVITE LINK
     (BACKEND HANDLES REFERRAL)
     Uses /start → works from
     WhatsApp, browser, anywhere
  ========================= */
  useEffect(() => {
    if (!user?.id) return

    const code = btoa(`${user.id}_${Date.now()}`)
      .replace(/[^a-zA-Z0-9]/g, "")
      .slice(0, 10)

    // ✅ NEW BOT USERNAME
    setInviteLink(
      `https://t.me/web3ngroktest_bot?start=ref_${code}_${user.id}`
    )
  }, [user?.id])

  /* =========================
     FETCH INVITED FRIENDS
     (READ ONLY FROM FIREBASE)
  ========================= */
  useEffect(() => {
    if (!user?.id) return

    const referralsRef = ref(database, `users/${user.id}/referrals`)
    const unsubscribe = onValue(referralsRef, async (snapshot) => {
      if (!snapshot.exists()) {
        setInvitedFriends([])
        return
      }

      const ids = Object.values(snapshot.val())

      const users = await Promise.all(
        ids.map(async (id) => {
          const snap = await get(ref(database, `users/${id}`))
          if (!snap.exists()) return null
          const data = snap.val()
          return {
            id,
            name: data.name || "Unknown",
            networkScore: data.Score?.network_score || 0
          }
        })
      )

      setInvitedFriends(users.filter(Boolean))
    })

    return () => unsubscribe()
  }, [user?.id])

  /* =========================
     SHARE FUNCTIONS
  ========================= */
  const shareToTelegram = () => {
    window.open(
      `https://t.me/share/url?url=${encodeURIComponent(inviteLink)}&text=${encodeURIComponent(
        "Join me and earn rewards!"
      )}`,
      "_blank"
    )
  }

  const shareToWhatsApp = () => {
    window.open(
      `https://wa.me/?text=${encodeURIComponent(
        `Join me and earn rewards! ${inviteLink}`
      )}`,
      "_blank"
    )
  }

  const copyToClipboard = async () => {
    await navigator.clipboard.writeText(inviteLink)
    return true
  }

  return (
    <ReferralContext.Provider
      value={{
        inviteLink,
        invitedFriends,
        shareToTelegram,
        shareToWhatsApp,
        copyToClipboard
      }}
    >
      {children}
    </ReferralContext.Provider>
  )
}
