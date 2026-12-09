import mongoose from "mongoose";

// =====================================
// TASK ATTACHMENT SCHEMA
// =====================================

const attachmentSchema = new mongoose.Schema(
  {
    fileName: {
      type: String,
      required: true,
      trim: true,
    },

    folderPath: {
      type: String,
      default: "",
      maxlength: 500,
    },

    fileUrl: {
      type: String,
      required: true,
    },

    publicId: {
      type: String,
      default: "",
    },

    fileType: {
      type: String,
      enum: ["image", "file"],
      default: "file",
    },

    format: {
      type: String,
      default: "",
    },
  },
  { _id: true }
);

// =====================================
// TASK SCHEMA
// =====================================

const taskSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },

    description: {
      type: String,
      default: "",
      trim: true,
    },

    status: {
      type: String,
      enum: ["To Do", "In Progress", "Completed"],
      default: "To Do",
    },

    priority: {
      type: String,
      enum: ["Low", "Medium", "High"],
      default: "Medium",
    },

    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    dueDate: {
      type: Date,
      default: null,
    },

    // FILES AND IMAGES ATTACHED TO TASK
    attachments: {
      type: [attachmentSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

// =====================================
// DATABASE INDEXES
// =====================================

taskSchema.index({ createdBy: 1, createdAt: -1 });
taskSchema.index({ assignedTo: 1, status: 1 });

// =====================================
// EXPORT MODEL
// =====================================

const Task = mongoose.model("Task", taskSchema);

export default Task;