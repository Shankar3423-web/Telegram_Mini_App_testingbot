// // src/App.js
// import React, { useState } from "react";
// import GameUI from "./GameUI";
// import Game from "./Game";
// import InstructionsPopup from "./InstructionsPopup";
// import GameOverPopup from "./GameOverPopup";
// import "../../Styles/gameComponent.css";

// function GameComponent() {
//   const [gameStarted, setGameStarted] = useState(false);
//   const [gameOver, setGameOver] = useState(false);
//   const [finalScore, setFinalScore] = useState(0);
//   const [highScore, setHighScore] = useState(0);
//   const [gameKey, setGameKey] = useState(0); // for remounting on restart

//   const handleStartGame = () => {
//     setGameStarted(true);
//     setGameOver(false);
//   };

//   const handleGameOver = (score, high) => {
//     setFinalScore(score);
//     setHighScore(high);
//     setGameOver(true);
//   };

//   const handleRestart = () => {
//     setGameKey(prev => prev + 1); // force remount
//     setGameOver(false);
//     // For try-again, you might automatically start the game,
//     // so no need to set gameStarted to false.
//   };

//   return (
//     <div id="app-container">
//       <GameUI />
//       <Game key={gameKey} startGame={gameStarted} onGameOver={handleGameOver} />
//       {!gameStarted && (
//         <InstructionsPopup show={true} onStart={handleStartGame} />
//       )}
//       <GameOverPopup
//         show={gameOver}
//         finalScore={finalScore}
//         highScore={highScore}
//         onRestart={handleRestart}
//       />


//     </div>
//   );
// }

// export default GameComponent;
import React, { useState } from "react";
import GameUI from "./GameUI";
import Game from "./Game";
import InstructionsPopup from "./InstructionsPopup";
import GameOverPopup from "./GameOverPopup";
import { useTelegram } from "../../reactContext/TelegramContext.js";
import { database } from "../../services/FirebaseConfig.js";
import { ref, get, update } from "firebase/database";

import "../../Styles/gameComponent.css";


function GameComponent() {
  const [gameStarted, setGameStarted] = useState(false);
  const [gameOver, setGameOver] = useState(false);
  const [finalScore, setFinalScore] = useState(0);
  const [highScore, setHighScore] = useState(0);
  const [gameKey, setGameKey] = useState(0); // used for remounting on restart
  const { user } = useTelegram();


  const decreaseTicketCount = async (userId) => {
    if (!userId) return;

    const ticketRef = ref(database, `users/${userId}/Score/no_of_tickets`);

    try {
      const snapshot = await get(ticketRef);

      if (snapshot.exists()) {
        let currentTickets = snapshot.val();

        if (currentTickets > 0) {
          await update(ref(database, `users/${userId}/Score`), {
            no_of_tickets: currentTickets - 1,
          });
          console.log("Ticket count decreased successfully.");
        } else {
          console.log("No more tickets left.");
        }
      } else {
        console.log("No tickets found.");
      }
    } catch (error) {
      console.error("Error updating ticket count:", error);
    }
  }

  const completeGameTask = async () => {
    const dailyTasksRef = ref(database, `tasks/daily`);
    try {
      const tasksSnapshot = await get(dailyTasksRef);
      const tasksData = tasksSnapshot.val() || {};
      const gameTaskId = Object.keys(tasksData).find(key => tasksData[key].type === "game");

      if (gameTaskId) {
        // Assume target is 1 for "Play Game" (Daily)
        const taskStatusRef = ref(database, `connections/${user.id}/tasks/daily/${gameTaskId}`);
        await update(taskStatusRef, {
          progress: 1,
          completed: true
        });
        console.log("Game task marked as completed");
      }

      // --- Update Achievements (Passive) ---
      const achievementsRef = ref(database, `tasks/achievements`);
      const achSnapshot = await get(achievementsRef);
      if (achSnapshot.exists()) {
        const achData = achSnapshot.val();
        const gameAchievements = Object.entries(achData).filter(([_, t]) => t.type === 'game');

        for (const [achId, achTask] of gameAchievements) {
          const achUserRef = ref(database, `connections/${user.id}/tasks/achievements/${achId}`);
          const achUserSnap = await get(achUserRef);
          const currentProgress = achUserSnap.val()?.progress || 0;
          const newProgress = currentProgress + 1;

          await update(achUserRef, {
            progress: newProgress,
            completed: newProgress >= achTask.target
          });
        }
      }
    } catch (error) {
      console.error("Error completing game task:", error);
    }
  };

  const handleStartGame = () => {
    setGameStarted(true);
    setGameOver(false);


    let userId = user.id
    decreaseTicketCount(userId)

  };

  const handleGameOver = (score, high) => {
    setFinalScore(score);
    setHighScore(high);
    setGameOver(true);
    completeGameTask();
  };

  const handleRestart = () => {
    setGameKey((prev) => prev + 1);
    setGameStarted(false);
    setGameOver(false);
    // Task update moved to handleGameOver
  };

  // When the Back button is clicked, we set gameStarted to false.
  // That unmounts the Game component so its cleanup stops the music.
  const handleBack = () => {
    setGameStarted(false);
  };

  return (
    <div id="app-container">
      <GameUI />
      <Game key={gameKey} startGame={gameStarted} onGameOver={handleGameOver} />
      {!gameStarted && (
        <InstructionsPopup show={true} onStart={handleStartGame} onBack={handleBack} />
      )}
      <GameOverPopup
        show={gameOver}
        finalScore={finalScore}
        highScore={highScore}
        onRestart={handleRestart}
        onBack={handleBack}
      />

    </div>

  );
}

export default GameComponent;
