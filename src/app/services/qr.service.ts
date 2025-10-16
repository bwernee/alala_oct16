import { Injectable } from '@angular/core';
import { BarcodeScanner } from '@capacitor-community/barcode-scanner';

interface ScanResult {
  text: string;
}

@Injectable({
  providedIn: 'root'
})
export class QrService {
  constructor() { }

  /** Scan QR code using Capacitor Barcode Scanner */
  async scan(): Promise<ScanResult> {
    try {
      // Check if camera permission is granted
      const permission = await BarcodeScanner.checkPermission({ force: true });
      
      if (permission.granted) {
        // Hide background content to show camera
        await BarcodeScanner.hideBackground();
        
        // Start scanning
        const result = await BarcodeScanner.startScan();
        
        if (result.hasContent) {
          return { text: result.content || '' };
        } else {
          throw new Error('No QR code content detected');
        }
      } else {
        throw new Error('Camera permission not granted');
      }
    } catch (error) {
      console.error('QR scan error:', error);
      
      // Fallback to manual input
      const manualInput = prompt('Camera not available. Please enter the security code manually:') || '';
      return { text: manualInput };
    }
  }

  /** Stop scanning and show background again */
  async stopScan(): Promise<void> {
    try {
      await BarcodeScanner.stopScan();
      await BarcodeScanner.showBackground();
    } catch (error) {
      console.error('Error stopping scan:', error);
    }
  }
}
