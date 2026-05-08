import { useEffect } from "react"
import { useReferral } from "../../reactContext/ReferralContext"

const InviteModel = ({ isOpen, onClose }) => {
  const { inviteLink, shareToTelegram, copyToClipboard } = useReferral()
  const tg = window.Telegram.WebApp

  useEffect(() => {
    const esc = (e) => {
      if (e.key === "Escape" && isOpen) onClose()
    }
    window.addEventListener("keydown", esc)
    return () => window.removeEventListener("keydown", esc)
  }, [isOpen, onClose])

  useEffect(() => {
    document.body.style.overflow = isOpen ? "hidden" : "auto"
    return () => {
      document.body.style.overflow = "auto"
    }
  }, [isOpen])

  if (!isOpen) return null

  const handleCopy = async () => {
    await copyToClipboard()
    tg.showPopup({
      title: "Copied",
      message: "Invite link copied successfully",
      buttons: [{ type: "ok" }]
    })
  }

  return (
    <div className="fixed inset-0 flex items-center justify-center bg-black bg-opacity-40 z-50">
      <div className="bg-white/10 backdrop-blur-md px-5 py-5 rounded-lg shadow-lg max-w-md w-full">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-xl font-bold text-white">Invite a friend</h2>
          <button className="text-white text-2xl font-bold" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="flex justify-center mb-6">
          <img
            src={`https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=${encodeURIComponent(inviteLink)}`}
            alt="QR Code"
            className="w-60 h-60"
          />
        </div>

        <div className="flex flex-col gap-3">
          <button
            className="bg-pink-500 text-white py-2 rounded font-semibold"
            onClick={shareToTelegram}
          >
            Send via Telegram
          </button>

          <button
            className="bg-indigo-600 text-white py-2 rounded font-semibold"
            onClick={handleCopy}
          >
            Copy link
          </button>

          <button
            className="bg-gray-500 text-white py-2 rounded font-semibold"
            onClick={onClose}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}

export default InviteModel
