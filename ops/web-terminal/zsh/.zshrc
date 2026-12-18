# Loaded only by Zsh windows in the web terminal.
bindkey -e
setopt prompt_percent inc_append_history hist_ignore_dups hist_ignore_space
unsetopt prompt_subst
HISTFILE="$ZDOTDIR/history"
HISTSIZE=3000
SAVEHIST=2000
autoload -Uz compinit
compinit -D
_osher_prompt() {
  local last=$? branch label=''
  if (( ${+commands[git]} )); then
    branch=$(command git symbolic-ref --quiet --short HEAD 2>/dev/null) || \
      branch=$(command git rev-parse --short HEAD 2>/dev/null) || branch=''
    if [[ -n "$branch" ]]; then
      branch=${branch//\%/%%}
      # The Git string is literal; escape '%' before Zsh expands the prompt.
      label=" %F{cyan}⑂ %20>…>${branch}%>>%f"
    fi
  fi
  local result='%F{green}❯%f'
  if (( last != 0 )); then result="%F{red}× ${last} ❯%f"; fi
  PROMPT='%F{blue}◆ osher%f %F{cyan}▸%f %20>…>%~%>>'"${label}"$'\n'"${result} "
}
autoload -Uz add-zsh-hook
add-zsh-hook precmd _osher_prompt
# One welcome per shell, including when the config is applied to an existing shell.
if [[ -z ${_osher_welcomed-} ]]; then
  typeset -g _osher_welcomed=1
  print -P -- $'\n%F{blue}%B◆ Welcome to Osher%b%f'
  print -P -- $'%F{cyan}  SERVER  /  ZSH%f\n'
fi
