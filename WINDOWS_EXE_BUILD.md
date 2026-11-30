# Windows Desktop EXE Installer Guide

This application is built to run **100% offline on Windows** with a local SQLite database (`pharma_bi.db`) stored inside the Windows AppData folder (`%APPDATA%\Pharma Business Intelligence & Stock Manager\pharma-data\`) so all business records remain safe across Windows restarts and software updates.

## Prerequisites on Windows Build Machine
1. Install **Node.js 22 LTS (x64)** from nodejs.org.
2. Install **Visual Studio Build Tools** (C++ Desktop workload) or `windows-build-tools` if rebuilding native `better-sqlite3` for Electron.

## Steps to Build the Windows `.exe` Installer

1. Copy the complete project folder to your Windows PC and open PowerShell in that folder.
2. Install project dependencies and Electron packaging tools:
   ```powershell
   npm install
   npm install -D electron electron-builder @electron/rebuild
   npx electron-rebuild -f -w better-sqlite3
   ```
3. Build the production React bundle and create the Windows NSIS `.exe` installer:
   ```powershell
   npm run dist:win
   ```
4. Once complete, find your Windows installer inside the `release\` folder:
   - `release\Pharma Business Intelligence & Stock Manager Setup x.x.x.exe`
5. Double-click the `.exe` installer to install on any Windows 10 / Windows 11 PC. It creates Desktop and Start Menu shortcuts and runs completely offline without internet access.

## Data Persistence & Backups on Windows
- **Primary SQLite Database**: `%APPDATA%\Pharma Business Intelligence & Stock Manager\pharma-data\pharma_bi.db`
- **Automatic Backups**: `%APPDATA%\Pharma Business Intelligence & Stock Manager\pharma-data\backups\`
- You can also download `.db` or `.json` backups and restore them anytime from the **Backup & Security** screen inside the application.
