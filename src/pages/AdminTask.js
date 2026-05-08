import React, { useEffect, useState } from "react";
import { ref, push, set, onValue, remove, update } from "firebase/database";
import { database } from "../services/FirebaseConfig";
import "../Styles/AdminTask.css";

const CATEGORIES = ["normal", "daily", "weekly", "achievements"];
const TYPES = ["news", "game", "watch", "social", "partnership", "misc", "meta"];

export default function AdminTask() {
  const [tasks, setTasks] = useState([]);
  const [form, setForm] = useState({
    title: "",
    description: "",
    category: "",
    type: "",
    target: 1,
    xp: 0,
    url: "",
    resetPolicy: "never", // Default
  });
  const [editing, setEditing] = useState(null);

  useEffect(() => {
    const unsubscribers = [];
    const all = {};

    CATEGORIES.forEach((cat) => {
      const r = ref(database, `tasks/${cat}`);
      const unsub = onValue(r, (snap) => {
        const data = snap.val() || {};
        all[cat] = Object.entries(data).map(([id, t]) => ({
          id,
          category: cat,
          ...t,
        }));
        setTasks(CATEGORIES.flatMap((c) => all[c] || []));
      });
      unsubscribers.push(unsub);
    });

    return () => unsubscribers.forEach((u) => u && u());
  }, []);

  const handleChange = (e) =>
    setForm((p) => ({ ...p, [e.target.name]: e.target.value }));

  const resetForm = () => {
    setForm({
      title: "",
      description: "",
      category: "",
      type: "",
      target: 1,
      xp: 0,
      url: "",
      resetPolicy: "never",
    });
    setEditing(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const payload = {
      title: form.title,
      description: form.description,
      type: form.type,
      target: Number(form.target),
      xp: Number(form.xp),
      url: form.url || "",
      resetPolicy: form.resetPolicy || "never",
      updatedAt: Date.now(),
    };

    if (editing) {
      await update(
        ref(database, `tasks/${editing.category}/${editing.id}`),
        payload
      );
    } else {
      await set(
        push(ref(database, `tasks/${form.category}`)),
        { ...payload, createdAt: Date.now() }
      );
    }
    resetForm();
  };

  const handleDelete = async (task) => {
    if (!window.confirm("Delete task?")) return;
    await remove(ref(database, `tasks/${task.category}/${task.id}`));
  };

  return (
    <div className="task-container">
      <h1>Task Manager</h1>

      <form onSubmit={handleSubmit}>
        <input name="title" placeholder="Title" value={form.title} onChange={handleChange} required />
        <input name="description" placeholder="Description" value={form.description} onChange={handleChange} />

        <select name="category" value={form.category} onChange={handleChange} required>
          <option value="">Category</option>
          {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
        </select>

        <select name="type" value={form.type} onChange={handleChange} required>
          <option value="">Type</option>
          {TYPES.map(t => <option key={t} value={t}>{t}</option>)}
        </select>

        <select name="resetPolicy" value={form.resetPolicy} onChange={handleChange} required>
          <option value="never">Never</option>
          <option value="daily">Daily</option>
          <option value="weekly">Weekly</option>
          <option value="repeatable">Repeatable</option>
        </select>

        <input name="target" type="number" value={form.target} onChange={handleChange} />
        <input name="xp" type="number" value={form.xp} onChange={handleChange} required />
        <input name="url" placeholder="URL (optional)" value={form.url} onChange={handleChange} />

        <button type="submit">{editing ? "Update Task" : "Add Task"}</button>
      </form>

      <table>
        <thead>
          <tr>
            <th>#</th><th>Title</th><th>Category</th><th>Type</th><th>Reset</th><th>XP</th><th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {tasks.map((t, i) => (
            <tr key={`${t.category}-${t.id}`}>
              <td>{i + 1}</td>
              <td>{t.title}</td>
              <td>{t.category}</td>
              <td>{t.type}</td>
              <td>{t.resetPolicy || "never"}</td>
              <td>{t.xp}</td>
              <td>
                <button onClick={() => setEditing(t)}>Edit</button>
                <button onClick={() => handleDelete(t)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
