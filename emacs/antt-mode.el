;;; antt-mode.el --- Mode for AnTT, the proof language of Rattle -*- lexical-binding: t; -*-

;; Author: Rattlery <info@rattlery.dev>
;; Version: 0.1.1
;; Package-Requires: ((emacs "31.1"))
;; Keywords: languages
;; URL: https://github.com/rattlery/editors
;; SPDX-License-Identifier: Apache-2.0

;;; Commentary:

;; Comments and brackets of AnTT.  rattle-mode connects it to rtly.

;;; Code:

(defvar antt-mode-syntax-table
  (let ((table (make-syntax-table)))
    (modify-syntax-entry ?{ "(}1nb" table)
    (modify-syntax-entry ?} "){4nb" table)
    (modify-syntax-entry ?- "_ 123" table)
    (modify-syntax-entry ?\n ">" table)
    (modify-syntax-entry ?' "_" table)
    table)
  "Syntax of AnTT.")

;;;###autoload
(define-derived-mode antt-mode prog-mode "AnTT"
  "Mode for AnTT."
  (setq-local comment-start "-- "
              comment-end ""
              indent-tabs-mode nil
              font-lock-defaults '(nil)))

;;;###autoload
(add-to-list 'auto-mode-alist '("\\.antt\\'" . antt-mode))

(put 'antt-mode 'eglot-language-id "antt")

(provide 'antt-mode)
;;; antt-mode.el ends here
