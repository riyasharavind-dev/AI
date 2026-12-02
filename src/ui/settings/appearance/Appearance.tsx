import React from "react";
import { Position } from "./position/Position";
import "./appearance.css";

export const Appearance: React.FC = () => {
  return (
    <div className="appearance-page">
      <header className="appearance-header">
        <h2 className="appearance-title">Position</h2>
        <p className="appearance-subtitle">
          Choose where the FRIDAY Dynamic Island sits on your desktop.
        </p>
      </header>
      <Position />
    </div>
  );
};
