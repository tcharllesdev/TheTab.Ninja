console.log('Background service worker starting...');
//chrome.runtime.onMessageExternal.addListener((message, sender, sendResponse) => {
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "fetchFromGitHub") {
    handleGitHubFetch(message.config).then(sendResponse).catch(error => {
      sendResponse({ error: error.message });
    });
    return true;
  } else if (message.action === "pushToGitHub") {
    handleGitHubPush(message.config, message.content, message.baseCommit).then(sendResponse).catch(error => {
      sendResponse({ error: error.message, conflict: error.conflict });
    });
    return true;
  } else if (message.action === "getTabs") {
    chrome.windows.getAll({ populate: true }, async (windows) => {
      const result = [];
      // För varje fönster hämtas även tab-grupper
      for (const window of windows) {
        const groups = await new Promise((resolve) => {
          chrome.tabGroups.query({ windowId: window.id }, resolve);
        });
        const mappedGroups = groups.map(g => ({
          groupId: g.id,
          title: g.title,
          color: g.color
        }));
        const tabs = window.tabs.map(tab => ({
          tabId: tab.id,
          title: tab.title,
          url: tab.url,
          favIconUrl: tab.favIconUrl,
          groupId: tab.groupId
        }));
        result.push({
          windowId: window.id,
          tabs: tabs,
          groups: mappedGroups
        });
      }
      sendResponse(result);
    });
    return true;
  } else if (message.action === 'switchToTab') {
    chrome.windows.update(parseInt(message.windowId), { focused: true }, () => {
      chrome.tabs.update(parseInt(message.tabId), { active: true }, () => {
        if (chrome.runtime.lastError) {
          console.error("Error updating tab:", chrome.runtime.lastError);
        }
        sendResponse({ success: true });
      });
    });
    return true;
  }else if (message.action === 'fetchFavicon') {
    const { url } = message;

    // Improved favicon fetching with multiple fallbacks
    async function fetchGoogleFavicon(url) {
      try {
        const domain = new URL(url).hostname;
        
        // Try multiple favicon sources in order of reliability
        const faviconSources = [
          `https://www.google.com/s2/favicons?domain=${domain}&sz=32`,
          `https://favicons.githubusercontent.com/${domain}`,
          `https://${domain}/favicon.ico`,
          // Fallback to a generic icon if all fail
          'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+'
        ];
        
        // Try each source until one works
        for (const faviconUrl of faviconSources) {
          try {
            // For data URLs, skip the fetch and use directly
            if (faviconUrl.startsWith('data:')) {
              sendResponse({ faviconUrl });
              return;
            }
            
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 3000);
            
            const response = await fetch(faviconUrl, { 
              method: 'HEAD', // Only check if resource exists
              signal: controller.signal
            });
            
            clearTimeout(timeoutId);
            
            if (response.ok) {
              sendResponse({ faviconUrl });
              return;
            }
          } catch (err) {
            // Classify and handle different types of network errors silently
            if (err.name === 'AbortError') {
              console.debug('Favicon fetch timeout (suppressed):', faviconUrl);
            } else if (err.message && err.message.includes('ERR_CONNECTION_TIMED_OUT')) {
              console.debug('Connection timeout (suppressed):', faviconUrl);
            } else if (err.message && err.message.includes('ERR_NAME_NOT_RESOLVED')) {
              console.debug('DNS resolution failed (suppressed):', faviconUrl);
            } else {
              console.debug('Favicon fetch failed (suppressed):', err.message || 'Unknown error');
            }
            continue;
          }
        }
        
        // If all sources fail, use the embedded SVG fallback
        sendResponse({ 
          faviconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+',
        });
        
      } catch (error) {
        console.error('Error fetching favicon:', error);
        // Return embedded SVG as ultimate fallback
        sendResponse({ 
          faviconUrl: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMzIiIGhlaWdodD0iMzIiIHZpZXdCb3g9IjAgMCAzMiAzMiIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNCIgZmlsbD0iIzQ1NmJmNiIvPgo8cGF0aCBkPSJNOCAxMkgxNlY4SDE4VjEySDI0VjE0SDI0VjIwSDI0VjI0SDhWMjBIOFYxNEg4VjEyWiIgZmlsbD0id2hpdGUiLz4KPC9zdmc+',
        });
      }
    }

    // Anropa funktionen för att hämta favicon
    fetchGoogleFavicon(url);

    return true; // Behöver returnera true för att indikera asynkron hantering
  } else if (message.action === 'launchCollection') {
    const urls = message.urls;
    const collectionName = message.collectionName;

    const tabIds = [];
    let tabsCreated = 0;

    // Öppna varje URL i en ny tab och samla deras tabIds
    urls.forEach((url) => {
      chrome.tabs.create({ url: url }, (tab) => {
        if (chrome.runtime.lastError) {
          console.error('Error creating tab:', chrome.runtime.lastError);
          sendResponse({ success: false, error: chrome.runtime.lastError });
          return;
        }
        tabIds.push(tab.id);
        tabsCreated++;

        // När alla tabbar har skapats
        if (tabsCreated === urls.length) {
          // Gruppera dem
          chrome.tabs.group({ tabIds: tabIds }, (groupId) => {
            if (chrome.runtime.lastError) {
              console.error('Error grouping tabs:', chrome.runtime.lastError);
              sendResponse({ success: false, error: chrome.runtime.lastError });
              return;
            }
            // Uppdatera gruppens titel och färg
            chrome.tabGroups.update(groupId, {
              title: collectionName,
              color: "blue",
              collapsed: true
            }, () => {
              if (chrome.runtime.lastError) {
                console.error('Error updating tab group:', chrome.runtime.lastError);
                sendResponse({ success: false, error: chrome.runtime.lastError });
                return;
              }
              sendResponse({ success: true });
            });
          });
        }
      });
    });

    return true;
  }
});

chrome.tabs.onCreated.addListener((tab) => {
  if (tab.pendingUrl === "chrome://newtab/" || tab.url === "chrome://newtab/") {
    chrome.tabs.update(tab.id, { url: "bm.html" });    
  }
});

// Every GitHub request goes through here. "no-store" matters: GitHub lets the browser reuse
// an answer for 60 seconds, and merging with an old copy could undo newer changes.
async function githubRequest({ username, repo, pat }, path, failureText, { method = 'GET', body } = {}) {
  const response = await fetch(`https://api.github.com/repos/${username}/${repo}${path}`, {
    method,
    cache: 'no-store',
    headers: {
      'Authorization': `Bearer ${pat}`,
      'Accept': 'application/vnd.github.v3+json',
      'Content-Type': 'application/json'
    },
    body: body && JSON.stringify(body)
  });

  if (!response.ok) {
    const details = await response.json().catch(() => ({}));
    const reason = [response.status, details.message].filter(Boolean).join(': ');
    const error = new Error(`${failureText} (${reason})`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

async function handleGitHubFetch(config) {
  // Check the repository first, so that a missing file can only mean "nothing was synced yet"
  try {
    await githubRequest(config, '', 'Could not reach the repository');
  } catch (error) {
    if (error.status === 404) {
      throw new Error(`Repository "${config.username}/${config.repo}" not found`);
    } else if (error.status === 401) {
      throw new Error('Authentication failed');
    }
    throw error;
  }

  const ref = await githubRequest(config, '/git/ref/heads/main', 'Could not read the branch "main"');
  const baseCommit = ref.object.sha;

  let file;
  try {
    file = await githubRequest(config, `/contents/${config.filepath}?ref=${baseCommit}`, 'Could not download the file');
  } catch (error) {
    if (error.status === 404) {
      return { content: null, baseCommit };
    }
    throw error;
  }

  // Above 1 MB GitHub leaves the content out and it has to be read by its id
  if (!file.content) {
    file = await githubRequest(config, `/git/blobs/${file.sha}`, 'Could not download the file');
  }

  const decodedContent = decodeURIComponent(escape(atob(file.content)));
  return { content: JSON.parse(decodedContent), baseCommit };
}

// baseCommit is the version the content was merged with. Without "force", GitHub refuses
// the update if another computer has synced since then, instead of erasing its changes.
async function handleGitHubPush(config, content, baseCommit) {
  const parent = await githubRequest(config, `/git/commits/${baseCommit}`, 'Could not read the last commit');

  const blob = await githubRequest(config, '/git/blobs', 'Could not upload the file', {
    method: 'POST',
    body: {
      content: btoa(unescape(encodeURIComponent(JSON.stringify(content, null, 2)))),
      encoding: 'base64'
    }
  });

  const tree = await githubRequest(config, '/git/trees', 'Could not save the file', {
    method: 'POST',
    body: {
      base_tree: parent.tree.sha,
      tree: [{ path: config.filepath, mode: '100644', type: 'blob', sha: blob.sha }]
    }
  });

  const commit = await githubRequest(config, '/git/commits', 'Could not create the commit', {
    method: 'POST',
    body: { message: 'Update bookmarks', tree: tree.sha, parents: [baseCommit] }
  });

  try {
    await githubRequest(config, '/git/refs/heads/main', 'Could not update the branch "main"', {
      method: 'PATCH',
      body: { sha: commit.sha, force: false }
    });
  } catch (error) {
    error.conflict = error.status === 409 || error.status === 422;
    throw error;
  }

  return { success: true };
}

// Backup Functions
async function createBackup(data) {
  try {
    const timestamp = new Date().toLocaleDateString('sv-SE'); // YYYY-MM-DD, local time like the hour below
    const timeString = new Date().toTimeString().split(' ')[0].replace(/:/g, '-');
    const filename = `tabninja-backup-${timestamp}-${timeString}.json`;
    
    // Create data URL directly (works in service worker)
    const jsonString = JSON.stringify(data, null, 2);
    const dataUrl = 'data:application/json;charset=utf-8,' + encodeURIComponent(jsonString);
    
    // Try to use custom folder if available and supported
    if (data.autoBackup && data.autoBackup.useCustomFolder && data.autoBackup.customFolderName) {
      try {
        const downloadId = await chrome.downloads.download({
          url: dataUrl,
          filename: `${data.autoBackup.customFolderName}/${filename}`,
          saveAs: false
        });
        
        console.log('Backup created successfully in custom folder:', filename);
        return { success: true, filename, downloadId };
      } catch (customError) {
        console.warn('Custom folder backup failed, falling back to Downloads:', customError);
      }
    }
    
    // Default: use Downloads folder
    const downloadId = await chrome.downloads.download({
      url: dataUrl,
      filename: filename,
      saveAs: false
    });
    
    console.log('Backup created successfully:', filename);
    return { success: true, filename, downloadId };
  } catch (error) {
    console.error('Error creating backup:', error);
    throw error;
  }
}

async function cleanupOldBackups(keepDays = 7) {
  try {
    const downloads = await chrome.downloads.search({
      filenameRegex: 'tabninja-backup-.*\\.json$'
    });
    
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - keepDays);
    
    for (const download of downloads) {
      if (download.startTime && new Date(download.startTime) < cutoffDate) {
        try {
          await chrome.downloads.erase({ id: download.id });
          console.log('Cleaned up old backup:', download.filename);
        } catch (error) {
          console.warn('Could not clean up backup:', download.filename, error);
        }
      }
    }
  } catch (error) {
    console.error('Error cleaning up old backups:', error);
  }
}

async function createAutomaticBackup(data) {
  const result = await createBackup(data);
  await cleanupOldBackups(data.autoBackup.keepDays || 7);
  return result;
}

// Handle backup requests. The page decides when an automatic backup is due: the bookmarks
// live in its localStorage, which this worker cannot read.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  let backup;
  if (message.action === 'createManualBackup') {
    backup = createBackup(message.data);
  } else if (message.action === 'createAutomaticBackup') {
    backup = createAutomaticBackup(message.data);
  } else {
    return;
  }

  backup.then(sendResponse).catch(error => sendResponse({ error: error.message }));
  return true;
});
